from concurrent.futures import ThreadPoolExecutor

from django.db.models import Max
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from ...models import MarketQuoteCache, PortfolioAsset, StockDailyHistory, StockSyncMetadata
from ...services.market import (
    SUGGESTED_ASSETS,
    fetch_ticker_info,
    fetch_yfinance_history_rows,
    fetch_yfinance_quote_data,
    save_quote_cache,
    save_stock_history_rows,
)
from ..serializers.common import TICKER_REGEX


class MarketQuoteThrottle(UserRateThrottle):
    scope = "market_quote"


class MarketRefreshThrottle(UserRateThrottle):
    scope = "market_refresh"


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def market_suggestions_view(request):
    # apresenta as ações ativas do user juntamente com as sugestões selecionadas.
    own = PortfolioAsset.objects.filter(
        user=request.user, asset_type=PortfolioAsset.AssetType.STOCK, quantity__gt=0,
    ).exclude(ticker="").order_by("ticker").values("ticker", "name")
    return Response({"suggestions": SUGGESTED_ASSETS, "portfolio_stocks": list(own)})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
@throttle_classes([MarketQuoteThrottle])
def market_quote_view(request):
    # obtém cotação em tempo real e fundamentos de um ticker válido através do yfinance.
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
@throttle_classes([MarketRefreshThrottle])
def market_refresh_view(request):
    # atualiza cotação em cache e histórico de ações: rede yfinance em paralelo e escrita na base de dados na thread principal.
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
