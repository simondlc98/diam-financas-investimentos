import logging
from datetime import timedelta
from decimal import Decimal

import yfinance as yf
from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from ..models import (
    MarketQuoteCache,
    PortfolioAsset,
    StockDailyHistory,
    StockSyncMetadata,
)

logger = logging.getLogger(__name__)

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


def _to_decimal(value, default="0.0000"):
    if value is None:
        return Decimal(default)
    try:
        return Decimal(str(round(float(value), 4)))
    except (TypeError, ValueError):
        return Decimal(default)


def is_quote_fresh(quote_data):
    # indica se a cotação ainda é recente
    if not quote_data or not quote_data.get("fetched_at"):
        return False
    dt = parse_datetime(str(quote_data["fetched_at"]))
    if dt is None:
        return False
    if timezone.is_naive(dt):
        dt = timezone.make_aware(dt, timezone.get_current_timezone())
    return (timezone.now() - dt) < QUOTE_TTL


def fetch_yfinance_quote_data(raw_ticker, existing_cached=None, include_fundamentals=True):
    # obtém a cotação do yfinance sem efetuar leituras ou escritas na base de dados
    symbol = (raw_ticker or "").strip().upper()
    if not symbol:
        return None

    existing_cached = existing_cached or {}
    try:
        ticker = yf.Ticker(symbol)
        fast = getattr(ticker, "fast_info", None)
        info = (ticker.info or {}) if include_fundamentals else {}

        current_price = _safe_float(
            (fast.get("last_price") if fast is not None else None)
            if not include_fundamentals
            else (info.get("currentPrice") or info.get("regularMarketPrice"))
        )
        if current_price is None and fast is not None:
            current_price = _safe_float(fast.get("last_price"))

        previous_close = _safe_float(
            (fast.get("previous_close") if fast is not None else None)
            if not include_fundamentals
            else (info.get("previousClose") or info.get("regularMarketPreviousClose"))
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

        return {
            "ticker": symbol,
            "name": info.get("shortName") or info.get("longName") or existing_cached.get("name") or symbol,
            "current_price": round(current_price, 4),
            "currency": (
                (fast.get("currency") if fast is not None else None)
                or info.get("currency")
                or existing_cached.get("currency")
                or "USD"
            ),
            "previous_close": round(previous_close, 4) if previous_close else None,
            "day_change_pct": day_change_pct,
            "exchange": info.get("exchange") or existing_cached.get("exchange"),
            "sector": info.get("sector") or info.get("quoteType") or existing_cached.get("sector") or "N/D",
            "market_cap": info.get("marketCap") or existing_cached.get("market_cap"),
            "pe_ratio": _safe_float(info.get("trailingPE")) or existing_cached.get("pe_ratio"),
            "fifty_two_week_high": _safe_float(info.get("fiftyTwoWeekHigh")) or existing_cached.get("fifty_two_week_high"),
            "fifty_two_week_low": _safe_float(info.get("fiftyTwoWeekLow")) or existing_cached.get("fifty_two_week_low"),
            "fetched_at": timezone.now().isoformat(),
        }
    except Exception as exc:
        logger.warning("yfinance quote fetch failed for %s: %s", symbol, exc)
        return None


def save_quote_cache(symbol, data):
    # persiste os dados de cotação obtidos em MarketQuoteCache na thread que efetuou a chamada
    MarketQuoteCache.objects.update_or_create(
        ticker=symbol,
        defaults={"data": data},
    )


def fetch_ticker_info(raw_ticker, force=False, include_fundamentals=True):
    # obtém a cotação do mercado via yfinance, respeitando QUOTE_TTL exceto com force=True
    # quando include_fundamentals=False, usa fast_info leve em vez de ticker.info
    symbol = (raw_ticker or "").strip().upper()
    if not symbol:
        return None

    existing_cached = get_cached_quote(symbol)
    if not force and existing_cached and is_quote_fresh(existing_cached):
        return existing_cached

    data = fetch_yfinance_quote_data(
        symbol,
        existing_cached=existing_cached,
        include_fundamentals=include_fundamentals,
    )
    if data is None:
        return None
    save_quote_cache(symbol, data)
    return data


def get_cached_quote(raw_ticker):
    # lê a cotação de um ticker exclusivamente da cache local, sem chamadas externas
    symbol = (raw_ticker or "").strip().upper()
    if not symbol:
        return None
    cached = MarketQuoteCache.objects.filter(ticker=symbol).first()
    if cached and cached.data:
        return dict(cached.data)
    return None


def fetch_yfinance_history_rows(raw_ticker, latest_date=None, today=None):
    # obtém barras diárias de fecho do yfinance como objetos StockDailyHistory não guardados (sem acesso à base de dados)
    symbol = (raw_ticker or "").strip().upper()
    if not symbol:
        return None

    today = today or timezone.localdate()
    try:
        yf_ticker = yf.Ticker(symbol)
        if latest_date is not None:
            start_date = latest_date - timedelta(days=2)
            end_date = today + timedelta(days=1)
            hist = yf_ticker.history(
                start=start_date.isoformat(),
                end=end_date.isoformat(),
                interval="1d",
            )
        else:
            hist = yf_ticker.history(period="1y", interval="1d")
    except Exception as exc:
        logger.warning("yfinance history fetch failed for %s: %s", symbol, exc)
        return None

    if hist is None or hist.empty:
        return None

    records = []
    for idx, row in hist.iterrows():
        bar_date = idx.date() if hasattr(idx, "date") else idx
        records.append(
            StockDailyHistory(
                ticker=symbol,
                date=bar_date,
                open_price=_to_decimal(row.get("Open")),
                high_price=_to_decimal(row.get("High")),
                low_price=_to_decimal(row.get("Low")),
                close_price=_to_decimal(row.get("Close")),
                volume=int(row.get("Volume") or 0),
            )
        )
    return records


def save_stock_history_rows(symbol, records, today=None):
    # insere ou atualiza em lote os registos StockDailyHistory e atualiza StockSyncMetadata na thread chamadora
    if not records:
        return False
    today = today or timezone.localdate()
    with transaction.atomic():
        StockDailyHistory.objects.bulk_create(
            records,
            update_conflicts=True,
            unique_fields=["ticker", "date"],
            update_fields=[
                "open_price",
                "high_price",
                "low_price",
                "close_price",
                "volume",
            ],
        )
        StockSyncMetadata.objects.update_or_create(
            ticker=symbol,
            defaults={"last_synced_date": today},
        )
    return True


def sync_stock_history(raw_ticker, force=False):
    # insere ou atualiza em lote as barras diárias de fecho de um ticker, preenchendo lacunas desde a última barra
    symbol = (raw_ticker or "").strip().upper()
    if not symbol:
        return False

    today = timezone.localdate()
    meta, _ = StockSyncMetadata.objects.get_or_create(ticker=symbol)
    latest_row = StockDailyHistory.objects.filter(ticker=symbol).order_by("-date").first()

    if not force and meta.last_synced_date == today and latest_row is not None:
        return False

    records = fetch_yfinance_history_rows(
        symbol,
        latest_date=latest_row.date if latest_row is not None else None,
        today=today,
    )
    return save_stock_history_rows(symbol, records, today=today)


def sync_all_stocks_history(force=False):
    # sincroniza o histórico diário de fecho uma vez por ticker ativo único em todas as carteiras
    tickers = (
        PortfolioAsset.objects.filter(
            asset_type=PortfolioAsset.AssetType.STOCK,
            quantity__gt=0,
        )
        .exclude(ticker="")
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
