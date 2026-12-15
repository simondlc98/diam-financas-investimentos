from datetime import timedelta
from decimal import Decimal

import yfinance as yf
from django.db import transaction
from django.utils import timezone

from .models import (
    MarketQuoteCache,
    PortfolioAsset,
    StockDailyHistory,
    StockSyncMetadata,
    to_tradingview_symbol,
)

QUOTE_TTL = timedelta(minutes=15)

SUGGESTED_ASSETS = [
    {
        "ticker": "AAPL",
        "name": "Apple Inc.",
        "asset_type": "stock",
        "description": "Ação tecnológica de grande capitalização (EUA).",
    },
    {
        "ticker": "MSFT",
        "name": "Microsoft Corporation",
        "asset_type": "stock",
        "description": "Líder em cloud, software empresarial e IA.",
    },
    {
        "ticker": "NVDA",
        "name": "NVIDIA Corporation",
        "asset_type": "stock",
        "description": "Semicondutores e infraestrutura de inteligência artificial.",
    },
    {
        "ticker": "SPY",
        "name": "SPDR S&P 500 ETF",
        "asset_type": "other",
        "description": "ETF que replica as 500 maiores empresas dos EUA.",
    },
    {
        "ticker": "VWCE.DE",
        "name": "Vanguard FTSE All-World",
        "asset_type": "other",
        "description": "ETF global diversificado em ações mundiais (EUR).",
    },
    {
        "ticker": "BTC-USD",
        "name": "Bitcoin",
        "asset_type": "crypto",
        "description": "Principal criptomoeda por capitalização de mercado.",
    },
    {
        "ticker": "ETH-USD",
        "name": "Ethereum",
        "asset_type": "crypto",
        "description": "Rede de contratos inteligentes e segunda maior cripto.",
    },
]


def _safe_float(value):
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def is_quote_fresh(quote_data):
    """Return True if quote_data has a fetched_at timestamp within QUOTE_TTL."""
    if not quote_data or not quote_data.get("fetched_at"):
        return False
    from django.utils.dateparse import parse_datetime

    dt = parse_datetime(str(quote_data["fetched_at"]))
    if dt is None:
        return False
    if timezone.is_naive(dt):
        dt = timezone.make_aware(dt, timezone.get_current_timezone())
    return (timezone.now() - dt) < QUOTE_TTL


def fetch_ticker_info(raw_ticker, force=False):
    """Fetch market quote via yfinance, honoring QUOTE_TTL unless force=True."""
    symbol = (raw_ticker or "").strip().upper()
    if not symbol:
        return None

    if not force:
        cached = MarketQuoteCache.objects.filter(ticker=symbol).first()
        if cached and cached.data and is_quote_fresh(cached.data):
            return dict(cached.data)

    try:
        ticker = yf.Ticker(symbol)
        info = ticker.info or {}
        fast = getattr(ticker, "fast_info", None)

        current_price = _safe_float(
            info.get("currentPrice") or info.get("regularMarketPrice")
        )
        if current_price is None and fast is not None:
            current_price = _safe_float(fast.get("last_price"))

        previous_close = _safe_float(
            info.get("previousClose") or info.get("regularMarketPreviousClose")
        )
        if previous_close is None and fast is not None:
            previous_close = _safe_float(fast.get("previous_close"))

        if current_price is None:
            return None

        day_change_pct = None
        if previous_close and previous_close > 0:
            day_change_pct = round(
                ((current_price - previous_close) / previous_close) * 100, 2
            )

        data = {
            "ticker": symbol,
            "name": info.get("shortName") or info.get("longName") or symbol,
            "current_price": round(current_price, 4),
            "currency": info.get("currency") or "USD",
            "previous_close": round(previous_close, 4) if previous_close else None,
            "day_change_pct": day_change_pct,
            "exchange": info.get("exchange"),
            "sector": info.get("sector") or info.get("quoteType") or "N/D",
            "market_cap": info.get("marketCap"),
            "pe_ratio": _safe_float(info.get("trailingPE")),
            "fifty_two_week_high": _safe_float(info.get("fiftyTwoWeekHigh")),
            "fifty_two_week_low": _safe_float(info.get("fiftyTwoWeekLow")),
            "fetched_at": timezone.now().isoformat(),
        }
        MarketQuoteCache.objects.update_or_create(
            ticker=symbol,
            defaults={"data": data},
        )
        return data
    except Exception:
        return None


def get_cached_quote(raw_ticker):
    """Read a ticker quote strictly from local DB cache without external calls."""
    symbol = (raw_ticker or "").strip().upper()
    if not symbol:
        return None
    cached = MarketQuoteCache.objects.filter(ticker=symbol).first()
    if cached and cached.data:
        return dict(cached.data)
    return None


def _to_decimal(value, default="0.0000"):
    if value is None:
        return Decimal(default)
    try:
        return Decimal(str(round(float(value), 4)))
    except (TypeError, ValueError):
        return Decimal(default)


def sync_stock_history(raw_ticker, force=False):
    """Fetch and store daily EOD bars for a stock ticker, at most once per day."""
    symbol = (raw_ticker or "").strip().upper()
    if not symbol:
        return False

    today = timezone.localdate()
    meta, _ = StockSyncMetadata.objects.get_or_create(ticker=symbol)
    has_rows = StockDailyHistory.objects.filter(ticker=symbol).exists()

    if not force and meta.last_synced_date == today and has_rows:
        return False

    period = "5d" if has_rows else "1y"
    try:
        hist = yf.Ticker(symbol).history(period=period, interval="1d")
    except Exception:
        return False

    if hist is None or hist.empty:
        return False

    with transaction.atomic():
        for idx, row in hist.iterrows():
            bar_date = idx.date() if hasattr(idx, "date") else idx
            StockDailyHistory.objects.update_or_create(
                ticker=symbol,
                date=bar_date,
                defaults={
                    "open_price": _to_decimal(row.get("Open")),
                    "high_price": _to_decimal(row.get("High")),
                    "low_price": _to_decimal(row.get("Low")),
                    "close_price": _to_decimal(row.get("Close")),
                    "volume": int(row.get("Volume") or 0),
                },
            )
        meta.last_synced_date = today
        meta.save(update_fields=["last_synced_date", "updated_at"])

    return True


def get_stock_history(raw_ticker, limit=365):
    """Return shared daily EOD history for a stock ticker."""
    symbol = (raw_ticker or "").strip().upper()
    if not symbol:
        return []
    qs = StockDailyHistory.objects.filter(ticker=symbol).order_by("-date")[:limit]
    return [
        {
            "date": item.date.isoformat(),
            "open": float(item.open_price),
            "high": float(item.high_price),
            "low": float(item.low_price),
            "close": float(item.close_price),
            "volume": item.volume,
        }
        for item in reversed(list(qs))
    ]


def sync_all_stocks_history(force=False):
    """Sync daily EOD history once per unique stock ticker across all portfolios."""
    tickers = (
        PortfolioAsset.objects.filter(asset_type=PortfolioAsset.AssetType.STOCK)
        .values_list("ticker", flat=True)
        .distinct()
    )
    synced = []
    skipped = []
    for ticker in tickers:
        if sync_stock_history(ticker, force=force):
            synced.append(ticker)
        else:
            skipped.append(ticker)
    return {"synced": synced, "skipped": skipped}
