from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from .market import (
    SUGGESTED_ASSETS,
    fetch_ticker_info,
    sync_stock_history,
    to_tradingview_symbol,
)
from .models import PortfolioAsset, StockSyncMetadata, UserProfile
from .optimization import optimize_for_user
from .serializers import (
    CompleteOnboardingSerializer,
    LoginSerializer,
    OnboardingAssetInputSerializer,
    PortfolioAssetSerializer,
    RegisterSerializer,
    UserSerializer,
    get_or_create_profile,
)


@api_view(["GET"])
@permission_classes([AllowAny])
def health(request):
    """Health-check endpoint to verify the REST API is accepting requests."""
    return Response({"status": "ok"})


@api_view(["POST"])
@permission_classes([AllowAny])
def register_view(request):
    """Register a new Django user and return an auth token."""
    serializer = RegisterSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.save()
    token, _ = Token.objects.get_or_create(user=user)
    return Response(
        {"token": token.key, "user": UserSerializer(user).data},
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
@permission_classes([AllowAny])
def login_view(request):
    """Authenticate an existing Django user and return an auth token."""
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.validated_data["user"]
    token, _ = Token.objects.get_or_create(user=user)
    return Response({"token": token.key, "user": UserSerializer(user).data})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout_view(request):
    """Invalidate the current user's auth token."""
    Token.objects.filter(user=request.user).delete()
    return Response({"detail": "Sessão terminada."})


@api_view(["GET", "PATCH"])
@permission_classes([IsAuthenticated])
def me_view(request):
    """Return or update the authenticated user's profile and risk preference."""
    if request.method == "PATCH":
        profile = get_or_create_profile(request.user)
        risk_profile = request.data.get("risk_profile")
        if risk_profile is not None:
            valid_choices = {choice[0] for choice in UserProfile.RiskProfile.choices}
            if risk_profile not in valid_choices:
                return Response(
                    {"detail": "Perfil de risco inválido."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            profile.risk_profile = risk_profile
            profile.save(update_fields=["risk_profile"])

        email = request.data.get("email")
        if email is not None:
            request.user.email = email.strip()
            request.user.save(update_fields=["email"])

    return Response(UserSerializer(request.user).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def market_suggestions_view(request):
    """Return curated asset suggestions for onboarding."""
    return Response({"suggestions": SUGGESTED_ASSETS})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def market_quote_view(request):
    """Fetch live quote and fundamentals for a ticker via yfinance."""
    ticker = request.query_params.get("ticker", "").strip()
    if not ticker:
        return Response(
            {"detail": "Parâmetro 'ticker' é obrigatório."},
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

    with transaction.atomic():
        for item in serializer.validated_data["assets"]:
            ticker = item["ticker"].strip().upper()
            snapshot = fetch_ticker_info(ticker) or {}
            if snapshot:
                snapshot["fetched_at"] = timezone.now().isoformat()
            PortfolioAsset.objects.create(
                user=request.user,
                ticker=ticker,
                name=(item.get("name") or ticker).strip(),
                asset_type=item["asset_type"],
                quantity=item["quantity"],
                purchase_price=item["purchase_price"],
                purchase_date=item.get("purchase_date"),
                notes=item.get("notes", ""),
                market_snapshot=snapshot,
            )
            if item["asset_type"] == PortfolioAsset.AssetType.STOCK:
                sync_stock_history(ticker)

        profile.risk_profile = serializer.validated_data["risk_profile"]
        profile.onboarding_completed = True
        profile.completed_at = timezone.now()
        profile.save()

    return Response({"user": UserSerializer(request.user).data})


def _build_decision_insight(risk_profile, total_invested, crypto_share_pct, total_pnl_pct):
    if total_invested <= 0:
        return "Adiciona ativos ao teu portfólio para receberes análises personalizadas ao teu perfil de risco."
    if risk_profile == "conservative" and crypto_share_pct > 20:
        return (
            f"Perfil Conservador: tens {crypto_share_pct:.1f}% em cripto, "
            "acima do recomendado (≤20%). Considera reforçar ETFs diversificados ou ações defensivas."
        )
    if risk_profile == "aggressive" and total_pnl_pct < -10:
        return (
            f"Perfil Agressivo: o portfólio está a {total_pnl_pct:.1f}%. "
            "Revê os fundamentos das posições com maior queda antes de reforçar."
        )
    return (
        f"Portfólio alinhado com o perfil {dict(get_risk_labels())[risk_profile]} "
        f"(retorno global de {total_pnl_pct:+.2f}%)."
    )


def get_risk_labels():
    return [
        ("conservative", "Conservador"),
        ("moderate", "Moderado"),
        ("aggressive", "Agressivo"),
    ]


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def dashboard_view(request):
    """Return portfolio summary, yfinance-enriched assets, and decision insight for request.user."""
    profile = get_or_create_profile(request.user)
    user_assets = PortfolioAsset.objects.filter(user=request.user)

    total_invested = Decimal("0")
    total_current = Decimal("0")
    by_type = {
        PortfolioAsset.AssetType.STOCK: Decimal("0"),
        PortfolioAsset.AssetType.CRYPTO: Decimal("0"),
        PortfolioAsset.AssetType.OTHER: Decimal("0"),
    }

    grouped = {}
    for asset in user_assets:
        entry = grouped.setdefault(
            asset.ticker,
            {
                "primary": asset,
                "quantity": Decimal("0"),
                "invested": Decimal("0"),
            },
        )
        entry["quantity"] += asset.quantity
        entry["invested"] += asset.quantity * asset.purchase_price

    enriched_assets = []
    for ticker, group in grouped.items():
        asset = group["primary"]
        qty = group["quantity"]
        invested = group["invested"]
        avg_price = (invested / qty) if qty > 0 else Decimal("0")

        quote = fetch_ticker_info(ticker)
        if quote and quote.get("current_price") is not None:
            current_price = Decimal(str(quote["current_price"]))
            snapshot = dict(quote)
            snapshot["fetched_at"] = timezone.now().isoformat()
            asset.market_snapshot = snapshot
            asset.save(update_fields=["market_snapshot"])
        elif asset.market_snapshot.get("current_price") is not None:
            current_price = Decimal(str(asset.market_snapshot["current_price"]))
            quote = asset.market_snapshot
        else:
            current_price = avg_price

        current_value = qty * current_price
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
                "tradingview_symbol": asset.tradingview_symbol
                or to_tradingview_symbol(asset.ticker, asset.asset_type),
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
            },
            "decision_insight": insight,
            "assets": enriched_assets,
        }
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def asset_detail_view(request, slug):
    """Return combined open position for a ticker and last yfinance historical sync date."""
    asset = PortfolioAsset.objects.filter(user=request.user, slug=slug).first()
    if not asset:
        return Response(
            {"detail": "Ativo não encontrado."},
            status=status.HTTP_404_NOT_FOUND,
        )

    positions = PortfolioAsset.objects.filter(user=request.user, ticker=asset.ticker).order_by(
        "id"
    )
    total_quantity = sum((p.quantity for p in positions), Decimal("0"))
    total_invested = sum((p.quantity * p.purchase_price for p in positions), Decimal("0"))
    avg_purchase_price = (
        (total_invested / total_quantity) if total_quantity > 0 else Decimal("0")
    )

    saved_snapshot = dict(asset.market_snapshot or {})
    live_quote = fetch_ticker_info(asset.ticker)
    if live_quote and live_quote.get("current_price") is not None:
        updated_snapshot = dict(live_quote)
        updated_snapshot["fetched_at"] = timezone.now().isoformat()
        asset.market_snapshot = updated_snapshot
        asset.save(update_fields=["market_snapshot"])
        current_price = Decimal(str(live_quote["current_price"]))
    elif saved_snapshot.get("current_price") is not None:
        current_price = Decimal(str(saved_snapshot["current_price"]))
    else:
        current_price = avg_purchase_price

    current_value = total_quantity * current_price
    pnl = current_value - total_invested
    pnl_pct = (pnl / total_invested * Decimal("100")) if total_invested > 0 else Decimal("0")

    purchases = []
    for p in positions:
        p_invested = p.quantity * p.purchase_price
        p_current = p.quantity * current_price
        p_pnl = p_current - p_invested
        p_pnl_pct = (p_pnl / p_invested * Decimal("100")) if p_invested > 0 else Decimal("0")
        purchases.append(
            {
                "id": p.id,
                "quantity": f"{p.quantity:.8f}".rstrip("0").rstrip("."),
                "purchase_price": f"{p.purchase_price:.4f}",
                "invested_value": f"{p_invested:.2f}",
                "current_value": f"{p_current:.2f}",
                "profit_loss": f"{p_pnl:.2f}",
                "profit_loss_pct": f"{p_pnl_pct:.2f}",
                "notes": p.notes,
            }
        )

    last_synced_date = None
    if asset.asset_type == PortfolioAsset.AssetType.STOCK:
        sync_stock_history(asset.ticker)
        meta = StockSyncMetadata.objects.filter(ticker=asset.ticker).first()
        if meta and meta.last_synced_date:
            last_synced_date = meta.last_synced_date.isoformat()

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
            "currency": (live_quote or saved_snapshot).get("currency") or "USD",
            "last_synced_date": last_synced_date,
            "tradingview_symbol": asset.tradingview_symbol
            or to_tradingview_symbol(asset.ticker, asset.asset_type),
            "purchases": purchases,
        }
    )
    return Response(data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def create_asset_view(request):
    """Add a new asset purchase to the authenticated user's portfolio."""
    serializer = OnboardingAssetInputSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    item = serializer.validated_data

    ticker = item["ticker"].strip().upper()
    snapshot = fetch_ticker_info(ticker) or {}
    if snapshot:
        snapshot["fetched_at"] = timezone.now().isoformat()

    asset_name = (item.get("name") or snapshot.get("name") or ticker).strip()
    asset = PortfolioAsset.objects.create(
        user=request.user,
        ticker=ticker,
        name=asset_name[:120],
        asset_type=item["asset_type"],
        quantity=item["quantity"],
        purchase_price=item["purchase_price"],
        purchase_date=item.get("purchase_date"),
        notes=item.get("notes", ""),
        market_snapshot=snapshot,
    )
    if item["asset_type"] == PortfolioAsset.AssetType.STOCK:
        sync_stock_history(ticker)

    return Response(
        PortfolioAssetSerializer(asset).data,
        status=status.HTTP_201_CREATED,
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def portfolio_optimize_view(request):
    """Run Monte Carlo portfolio optimization aligned with the user's risk profile."""
    profile = get_or_create_profile(request.user)
    requested_risk = request.query_params.get("risk_profile")
    valid_risks = {choice[0] for choice in UserProfile.RiskProfile.choices}
    risk_profile = (
        requested_risk if requested_risk in valid_risks else profile.risk_profile
    )
    mode = request.query_params.get("mode", "auto")
    if mode not in {"auto", "portfolio", "suggestions"}:
        mode = "auto"

    result = optimize_for_user(request.user, risk_profile=risk_profile, mode=mode)
    if not result:
        return Response(
            {
                "detail": "Não há dados históricos suficientes de ações para executar a simulação de Monte Carlo."
            },
            status=status.HTTP_400_BAD_REQUEST,
        )
    return Response(result)
