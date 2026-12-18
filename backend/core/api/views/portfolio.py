from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from ...models import (
    AssetOperation,
    MarketQuoteCache,
    PortfolioAsset,
    StockDailyHistory,
    StockSyncMetadata,
    UserProfile,
)
from ..serializers.common import get_or_create_profile
from ..serializers.auth import UserSerializer
from ..serializers.portfolio import (
    CompleteOnboardingSerializer,
    OnboardingAssetInputSerializer,
    OperationUpdateSerializer,
    PortfolioAssetSerializer,
)
from ...services.market import get_cached_quote, is_quote_fresh
from ...services.optimization import optimize_for_user


class OptimizeThrottle(UserRateThrottle):
    scope = "portfolio_optimize"


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def complete_onboarding_view(request):
    # guarda o perfil de risco e os ativos iniciais da carteira uma vez por utilizador
    profile = get_or_create_profile(request.user)
    if profile.onboarding_completed:
        return Response(
            {"detail": "O onboarding já foi concluído para esta conta."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    serializer = CompleteOnboardingSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    for item in serializer.validated_data["assets"]:
        if item.get("operation_type") != AssetOperation.OperationType.BUY:
            return Response(
                {"detail": "O onboarding só permite registar compras iniciais."},
                status=status.HTTP_400_BAD_REQUEST,
            )

    with transaction.atomic():
        for item in serializer.validated_data["assets"]:
            ticker = item["ticker"].strip().upper()
            snapshot = (get_cached_quote(ticker) or {}) if ticker else {}
            defaults = {
                "name": (item.get("name") or snapshot.get("name") or ticker).strip()[:120],
                "asset_type": item["asset_type"],
                "market_snapshot": snapshot,
            }
            if ticker:
                position, _ = PortfolioAsset.objects.get_or_create(
                    user=request.user, ticker=ticker, defaults=defaults,
                )
            else:
                position = PortfolioAsset.objects.create(user=request.user, ticker="", **defaults)
            AssetOperation.objects.create(
                asset=position,
                operation_type=AssetOperation.OperationType.BUY,
                quantity=item["quantity"],
                unit_price=item["purchase_price"],
                executed_at=item.get("executed_at") or timezone.localdate(),
                notes=item.get("notes", ""),
            )
            position.recalculate_from_operations()

        profile.risk_profile = serializer.validated_data["risk_profile"]
        profile.onboarding_completed = True
        profile.completed_at = timezone.now()
        profile.save()

    return Response({"user": UserSerializer(request.user).data})


def _build_decision_insight(risk_profile, total_invested, crypto_share_pct, total_pnl_pct):
    if total_invested <= 0:
        return "Sem posições registadas para cálculo de métricas."
    if risk_profile == "conservative" and crypto_share_pct > 20:
        return (
            f"Exposição atual em cripto de {crypto_share_pct:.1f}% "
            "(referência ilustrativa para perfil Conservador: ≤20%)."
        )
    return (
        f"Retorno global registado de {total_pnl_pct:+.2f}% "
        f"(perfil {dict(get_risk_labels())[risk_profile]})."
    )


def get_risk_labels():
    return [
        ("conservative", "Conservador"),
        ("moderate", "Moderado"),
        ("aggressive", "Agressivo"),
    ]


def _resolve_cached_price(asset, cached_quote_map, avg_price):
    # resolve o preço pela cache/localização do instantâneo e indica quando está desatualizado face ao QUOTE_TTL
    if asset.is_manual:
        return avg_price, None, False, None
    quote = cached_quote_map.get(asset.ticker) or (asset.market_snapshot or {})
    if quote.get("current_price") is not None:
        return (
            Decimal(str(quote["current_price"])),
            quote,
            not is_quote_fresh(quote),
            quote.get("fetched_at"),
        )
    return avg_price, None, True, None


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def dashboard_view(request):
    # devolve o resumo da carteira e as posições persistidas a partir da cache da base de dados
    profile = get_or_create_profile(request.user)
    user_assets = list(
        PortfolioAsset.objects.filter(user=request.user, quantity__gt=0)
    )

    total_invested = Decimal("0")
    total_current = Decimal("0")
    by_type = dict.fromkeys(PortfolioAsset.AssetType.values, Decimal("0"))

    cached_quote_map = {
        c.ticker: c.data
        for c in MarketQuoteCache.objects.filter(
            ticker__in=[a.ticker for a in user_assets if not a.is_manual]
        )
    }

    has_stale_quotes = False
    enriched_assets = []
    for asset in user_assets:
        qty = asset.quantity
        avg_price = asset.purchase_price
        invested = asset.invested_value

        current_price, quote, is_stale, updated_at = _resolve_cached_price(
            asset, cached_quote_map, avg_price
        )
        if is_stale:
            has_stale_quotes = True

        current_value = invested if asset.is_manual else qty * current_price
        pnl = current_value - invested
        pnl_pct = (pnl / invested * Decimal("100")) if invested > 0 else Decimal("0")

        total_invested += invested
        total_current += current_value
        by_type[asset.asset_type] = by_type.get(asset.asset_type, Decimal("0")) + current_value

        serialized = PortfolioAssetSerializer(asset).data
        serialized.update(
            {
                "quantity": f"{qty:.8f}".rstrip("0").rstrip("."),
                "purchase_price": f"{avg_price:.4f}",
                "invested_value": f"{invested:.2f}",
                "current_price": f"{current_price:.4f}",
                "current_value": f"{current_value:.2f}",
                "profit_loss": f"{pnl:.2f}",
                "profit_loss_pct": f"{pnl_pct:.2f}",
                "quote_stale": is_stale,
                "quote_updated_at": updated_at,
                "market": quote,
            }
        )
        enriched_assets.append(serialized)

    total_pnl = total_current - total_invested
    total_pnl_pct = (
        float(total_pnl / total_invested * Decimal("100"))
        if total_invested > 0
        else 0.0
    )
    crypto_val = by_type[PortfolioAsset.AssetType.CRYPTO]
    crypto_share = float(crypto_val / total_current * Decimal("100")) if total_current > 0 else 0.0

    insight = _build_decision_insight(
        profile.risk_profile,
        total_invested,
        crypto_share,
        total_pnl_pct,
    )

    return Response(
        {
            "user": UserSerializer(request.user).data,
            "summary": {
                "total_value": f"{total_current:.2f}",
                "total_invested": f"{total_invested:.2f}",
                "profit_loss": f"{total_pnl:.2f}",
                "profit_loss_pct": f"{total_pnl_pct:.2f}",
                "stocks": f"{by_type[PortfolioAsset.AssetType.STOCK]:.2f}",
                "crypto": f"{crypto_val:.2f}",
                "other": f"{by_type[PortfolioAsset.AssetType.OTHER]:.2f}",
                "real_estate": f"{by_type[PortfolioAsset.AssetType.REAL_ESTATE]:.2f}",
                "commodities": f"{by_type[PortfolioAsset.AssetType.COMMODITY]:.2f}",
                "savings": f"{by_type[PortfolioAsset.AssetType.SAVINGS]:.2f}",
            },
            "has_stale_quotes": has_stale_quotes,
            "decision_insight": insight,
            "assets": enriched_assets,
        }
    )


@api_view(["GET", "DELETE"])
@permission_classes([IsAuthenticated])
def asset_detail_view(request, slug):
    # devolve a posição e operações, ou apaga a posição e todo o seu histórico
    asset = PortfolioAsset.objects.filter(user=request.user, slug=slug).first()
    if not asset:
        return Response(
            {"detail": "Ativo não encontrado."},
            status=status.HTTP_404_NOT_FOUND,
        )

    if request.method == "DELETE":
        asset.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    total_quantity = asset.quantity
    avg_purchase_price = asset.purchase_price
    total_invested = asset.invested_value

    cached_quote = get_cached_quote(asset.ticker) if not asset.is_manual else None
    cached_map = {asset.ticker: cached_quote} if cached_quote else {}
    current_price, quote, is_stale, updated_at = _resolve_cached_price(
        asset, cached_map, avg_purchase_price
    )

    current_value = total_invested if asset.is_manual else total_quantity * current_price
    pnl = current_value - total_invested
    pnl_pct = (pnl / total_invested * Decimal("100")) if total_invested > 0 else Decimal("0")

    purchases = []
    for op in asset.operations.order_by("-executed_at", "-id"):
        op_invested = op.quantity * op.unit_price
        op_current = op.quantity * current_price
        is_sell = op.operation_type == AssetOperation.OperationType.SELL
        if is_sell:
            op_pnl_str = None
            op_pnl_pct_str = None
        else:
            op_pnl = op_current - op_invested
            op_pnl_pct = (op_pnl / op_invested * Decimal("100")) if op_invested > 0 else Decimal("0")
            op_pnl_str = f"{op_pnl:.2f}"
            op_pnl_pct_str = f"{op_pnl_pct:.2f}"
        purchases.append(
            {
                "id": op.id,
                "operation_type": op.operation_type,
                "executed_at": op.executed_at.isoformat(),
                "quantity": f"{op.quantity:.8f}".rstrip("0").rstrip("."),
                "purchase_price": f"{op.unit_price:.4f}",
                "invested_value": f"{op_invested:.2f}",
                "current_value": f"{op_current:.2f}",
                "profit_loss": op_pnl_str,
                "profit_loss_pct": op_pnl_pct_str,
                "notes": op.notes,
            }
        )

    last_synced_date = None
    evolution = []
    if asset.asset_type == PortfolioAsset.AssetType.STOCK and not asset.is_manual:
        meta = StockSyncMetadata.objects.filter(ticker=asset.ticker).first()
        if meta and meta.last_synced_date:
            last_synced_date = meta.last_synced_date.isoformat()

        ops = list(asset.operations.order_by("executed_at", "id"))
        if ops:
            first_op_date = ops[0].executed_at
            bars = list(
                StockDailyHistory.objects.filter(
                    ticker=asset.ticker, date__gte=first_op_date
                ).order_by("date")
            )
            op_idx = 0
            running_qty = Decimal("0")
            running_cost = Decimal("0")
            for bar in bars:
                while op_idx < len(ops) and ops[op_idx].executed_at <= bar.date:
                    op = ops[op_idx]
                    if op.operation_type == AssetOperation.OperationType.BUY:
                        running_cost += op.quantity * op.unit_price
                        running_qty += op.quantity
                    elif op.operation_type == AssetOperation.OperationType.SELL and running_qty > 0:
                        avg = running_cost / running_qty
                        sold = min(op.quantity, running_qty)
                        running_cost -= sold * avg
                        running_qty -= sold
                    op_idx += 1
                if running_qty > 0:
                    evolution.append(
                        {
                            "date": bar.date.isoformat(),
                            "market_value": round(float(running_qty * bar.close_price), 2),
                            "invested": round(float(running_cost), 2),
                        }
                    )

    data = PortfolioAssetSerializer(asset).data
    data.update(
        {
            "quantity": f"{total_quantity:.8f}".rstrip("0").rstrip("."),
            "purchase_price": f"{avg_purchase_price:.4f}",
            "invested_value": f"{total_invested:.2f}",
            "current_price": f"{current_price:.4f}",
            "current_value": f"{current_value:.2f}",
            "profit_loss": f"{pnl:.2f}",
            "profit_loss_pct": f"{pnl_pct:.2f}",
            "currency": (quote or {}).get("currency") or ("EUR" if asset.is_manual else "USD"),
            "market": quote,
            "quote_stale": is_stale,
            "quote_updated_at": updated_at,
            "last_synced_date": last_synced_date,
            "purchases": purchases,
            "evolution": evolution,
        }
    )
    return Response(data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def create_asset_view(request):
    # regista uma operação de compra ou venda e atualiza a posição persistida do PortfolioAsset
    serializer = OnboardingAssetInputSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    item = serializer.validated_data

    ticker = item["ticker"].strip().upper()
    op_type = item["operation_type"]
    qty = item["quantity"]
    unit_price = item["purchase_price"]
    executed_at = item.get("executed_at") or timezone.localdate()
    snapshot = (get_cached_quote(ticker) or {}) if ticker else {}

    with transaction.atomic():
        positions = PortfolioAsset.objects.select_for_update().filter(user=request.user)
        if "asset_id" in item:
            position = positions.filter(pk=item["asset_id"]).first()
            if not position:
                return Response(
                    {"detail": "Ativo não encontrado."}, status=status.HTTP_404_NOT_FOUND,
                )
            if ticker and ticker != position.ticker:
                return Response(
                    {"detail": "O ticker não corresponde à posição existente."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        else:
            position = positions.filter(ticker=ticker).first() if ticker else None
        if position:
            if item.get("asset_type", position.asset_type) != position.asset_type:
                return Response(
                    {"detail": "O tipo do ativo não corresponde à posição existente."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        if op_type == AssetOperation.OperationType.SELL:
            if not position or position.quantity < qty:
                return Response(
                    {"detail": "Quantidade insuficiente em carteira para vender."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        elif not position:
            asset_name = (item.get("name") or snapshot.get("name") or ticker).strip()
            position = PortfolioAsset.objects.create(
                user=request.user,
                ticker=ticker,
                name=asset_name[:120],
                asset_type=item["asset_type"],
                market_snapshot=snapshot,
            )
        new_name = (item.get("name") or "").strip()[:120]
        if new_name and new_name != position.name:
            position.name = new_name
            position.save(update_fields=["name"])

        AssetOperation.objects.create(
            asset=position,
            operation_type=op_type,
            quantity=qty,
            unit_price=unit_price,
            executed_at=executed_at,
            notes=item.get("notes", ""),
        )
        try:
            position.recalculate_from_operations()
        except ValueError as exc:
            transaction.set_rollback(True)
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

    return Response(
        PortfolioAssetSerializer(position).data,
        status=status.HTTP_201_CREATED,
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def portfolio_symbols_view(request):
    # endpoint leve que devolve apenas símbolos TradingView para a faixa de tickers do cabeçalho
    assets = PortfolioAsset.objects.filter(user=request.user, quantity__gt=0).exclude(ticker="").only(
        "ticker", "tradingview_symbol"
    )
    symbols = [
        {"proName": a.tradingview_symbol, "title": a.ticker.replace("-", ".")}
        for a in assets
    ]
    return Response({"symbols": symbols})


@api_view(["PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
def operation_detail_view(request, op_id):
    # edita ou elimina um asset e recalcula cronologicamente a respetiva posição associada
    with transaction.atomic():
        op = (
            AssetOperation.objects.select_for_update()
            .select_related("asset")
            .filter(id=op_id, asset__user=request.user)
            .first()
        )
        if not op:
            return Response(
                {"detail": "Operação não encontrada."},
                status=status.HTTP_404_NOT_FOUND,
            )
        position = PortfolioAsset.objects.select_for_update().get(pk=op.asset_id)

        if request.method == "DELETE":
            op.delete()
        else:
            serializer = OperationUpdateSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            validated = serializer.validated_data
            for field in ("operation_type", "quantity", "unit_price", "executed_at", "notes"):
                if field in validated:
                    setattr(op, field, validated[field])
            op.save()

        try:
            position.recalculate_from_operations()
        except ValueError as exc:
            transaction.set_rollback(True)
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

    return Response(
        {
            "quantity": f"{position.quantity:.8f}".rstrip("0").rstrip("."),
            "purchase_price": f"{position.purchase_price:.4f}",
            "purchase_date": position.purchase_date,
            "invested_value": f"{position.invested_value:.2f}",
        }
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@throttle_classes([OptimizeThrottle])
def portfolio_optimize_view(request):
    # executa a otimização de carteira por Monte Carlo alinhada com o perfil de risco do utilizador
    profile = get_or_create_profile(request.user)
    requested_risk = request.query_params.get("risk_profile")
    valid_risks = {choice[0] for choice in UserProfile.RiskProfile.choices}
    risk_profile = (
        requested_risk if requested_risk in valid_risks else profile.risk_profile
    )

    result = optimize_for_user(request.user, risk_profile=risk_profile)
    if not result:
        return Response(
            {
                "detail": "Não há dados históricos suficientes de ações para executar a simulação de Monte Carlo."
            },
            status=status.HTTP_400_BAD_REQUEST,
        )
    return Response(result)
