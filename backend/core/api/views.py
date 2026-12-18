from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

from django.db import transaction
from django.db.models import Max
from django.middleware.csrf import get_token
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import (
    api_view,
    authentication_classes,
    permission_classes,
    throttle_classes,
)
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle

from ..authentication import AUTH_COOKIE_NAME, get_token_ttl
from ..services.market import (
    SUGGESTED_ASSETS,
    fetch_ticker_info,
    fetch_yfinance_history_rows,
    fetch_yfinance_quote_data,
    get_cached_quote,
    is_quote_fresh,
    save_quote_cache,
    save_stock_history_rows,
    sync_stock_history,
)
from ..models import (
    AssetOperation,
    AuthToken,
    MarketQuoteCache,
    PortfolioAsset,
    StockDailyHistory,
    StockSyncMetadata,
    UserProfile,
)
from ..services.optimization import optimize_for_user
from .serializers import (
    CompleteOnboardingSerializer,
    LoginSerializer,
    MeUpdateSerializer,
    OnboardingAssetInputSerializer,
    OperationUpdateSerializer,
    PortfolioAssetSerializer,
    RegisterSerializer,
    TICKER_REGEX,
    UserSerializer,
    get_or_create_profile,
)


class LoginThrottle(AnonRateThrottle):
    scope = "auth_login"


class RegisterThrottle(AnonRateThrottle):
    scope = "auth_register"


class MarketQuoteThrottle(UserRateThrottle):
    scope = "market_quote"


class MarketRefreshThrottle(UserRateThrottle):
    scope = "market_refresh"


class OptimizeThrottle(UserRateThrottle):
    scope = "portfolio_optimize"


@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def health(request):
    """Health-check endpoint to verify the REST API is accepting requests."""
    return Response({"status": "ok"})


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([RegisterThrottle])
def register_view(request):
    """Register a new Django user without issuing a session token directly."""
    serializer = RegisterSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.save()
    return Response(
        {
            "user": UserSerializer(user).data,
            "detail": "Conta criada com sucesso. Inicia sessão para continuar.",
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([LoginThrottle])
def login_view(request):
    """Authenticate an existing Django user and set an expiring HttpOnly cookie + CSRF token."""
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.validated_data["user"]

    token = AuthToken.objects.create(user=user)
    get_token(request)

    response = Response({"user": UserSerializer(user).data})
    response.set_cookie(
        key=AUTH_COOKIE_NAME,
        value=token.key,
        max_age=int(get_token_ttl().total_seconds()),
        httponly=True,
        samesite="Lax",
        secure=request.is_secure(),
    )
    return response


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout_view(request):
    """Invalidate the current device's auth token and clear the HttpOnly cookie."""
    if isinstance(request.auth, AuthToken):
        request.auth.delete()
    response = Response({"detail": "Sessão terminada."})
    response.delete_cookie(AUTH_COOKIE_NAME, samesite="Lax")
    return response


@api_view(["GET", "PATCH"])
@permission_classes([IsAuthenticated])
def me_view(request):
    """Return or update the authenticated user's profile and risk preference."""
    if request.method == "PATCH":
        serializer = MeUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        validated = serializer.validated_data

        if "risk_profile" in validated:
            profile = get_or_create_profile(request.user)
            profile.risk_profile = validated["risk_profile"]
            profile.save(update_fields=["risk_profile"])

        if "email" in validated:
            request.user.email = validated["email"].strip()
            request.user.save(update_fields=["email"])

    return Response(UserSerializer(request.user).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def market_suggestions_view(request):
    """Offer the user's active stocks alongside the curated suggestions."""
    own = PortfolioAsset.objects.filter(
        user=request.user, asset_type=PortfolioAsset.AssetType.STOCK, quantity__gt=0,
    ).exclude(ticker="").order_by("ticker").values("ticker", "name")
    return Response({"suggestions": SUGGESTED_ASSETS, "portfolio_stocks": list(own)})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@throttle_classes([MarketQuoteThrottle])
def market_quote_view(request):
    """Fetch live quote and fundamentals for a validated ticker via yfinance."""
    ticker = request.query_params.get("ticker", "").strip().upper()
    if not ticker:
        return Response(
            {"detail": "Parâmetro 'ticker' é obrigatório."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if not TICKER_REGEX.match(ticker):
        return Response(
            {"detail": "Formato de ticker inválido (máx. 20 caracteres alfanuméricos)."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    data = fetch_ticker_info(ticker)
    if not data:
        return Response(
            {"detail": f"Não foi possível obter dados para '{ticker.upper()}'."},
            status=status.HTTP_404_NOT_FOUND,
        )
    return Response(data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def complete_onboarding_view(request):
    """Save risk profile and initial portfolio assets once per user."""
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
    """Resolve price from local cache/snapshot and flag staleness against QUOTE_TTL."""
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
    """Return portfolio summary and persisted positions from local DB cache."""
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


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def asset_detail_view(request, slug):
    """Return persisted position and operation history (buys/sells) from local DB."""
    asset = PortfolioAsset.objects.filter(user=request.user, slug=slug).first()
    if not asset:
        return Response(
            {"detail": "Ativo não encontrado."},
            status=status.HTTP_404_NOT_FOUND,
        )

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
    """Record a buy or sell operation and update the persisted PortfolioAsset position."""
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


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@throttle_classes([MarketRefreshThrottle])
def market_refresh_view(request):
    """Refresh cached quotes and stock history: parallel yfinance network I/O, main-thread DB writes."""
    user_assets = PortfolioAsset.objects.filter(user=request.user, quantity__gt=0).exclude(ticker="")
    seen = {}
    for asset in user_assets:
        seen.setdefault(asset.ticker, asset.asset_type)

    if not seen:
        return Response({"refreshed": [], "failed": []})

    tickers = list(seen.keys())
    stock_tickers = [t for t, atype in seen.items() if atype == PortfolioAsset.AssetType.STOCK]
    today = timezone.localdate()

    existing_quotes = {
        row.ticker: dict(row.data)
        for row in MarketQuoteCache.objects.filter(ticker__in=tickers)
        if row.data
    }
    synced_dates = dict(
        StockSyncMetadata.objects.filter(ticker__in=stock_tickers).values_list(
            "ticker", "last_synced_date"
        )
    )
    latest_history_dates = dict(
        StockDailyHistory.objects.filter(ticker__in=stock_tickers)
        .values("ticker")
        .annotate(max_date=Max("date"))
        .values_list("ticker", "max_date")
    )

    tasks = []
    for ticker, asset_type in seen.items():
        latest_date = latest_history_dates.get(ticker)
        needs_history = (
            asset_type == PortfolioAsset.AssetType.STOCK
            and (synced_dates.get(ticker) != today or latest_date is None)
        )
        tasks.append((ticker, existing_quotes.get(ticker), needs_history, latest_date))

    def _fetch_one(task):
        ticker, cached_quote, needs_history, latest_date = task
        quote = fetch_yfinance_quote_data(
            ticker,
            existing_cached=cached_quote,
            include_fundamentals=False,
        )
        history_rows = (
            fetch_yfinance_history_rows(ticker, latest_date=latest_date, today=today)
            if needs_history
            else None
        )
        return ticker, quote, history_rows

    with ThreadPoolExecutor(max_workers=min(4, len(tasks))) as executor:
        results = list(executor.map(_fetch_one, tasks))

    refreshed = []
    failed = []
    for ticker, quote, history_rows in results:
        if quote:
            save_quote_cache(ticker, quote)
            refreshed.append(ticker)
        else:
            failed.append(ticker)
        if history_rows:
            save_stock_history_rows(ticker, history_rows, today=today)

    return Response({"refreshed": refreshed, "failed": failed})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def portfolio_symbols_view(request):
    """Lightweight endpoint returning only TradingView symbols for the header ticker tape."""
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
    """Edit or delete an AssetOperation and recalculate its parent position chronologically."""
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
    """Run Monte Carlo portfolio optimization aligned with the user's risk profile."""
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
