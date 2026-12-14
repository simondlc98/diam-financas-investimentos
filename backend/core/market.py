import yfinance as yf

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


def fetch_ticker_info(raw_ticker):
    """Fetch current market quote and fundamentals for a ticker via yfinance."""
    symbol = (raw_ticker or "").strip().upper()
    if not symbol:
        return None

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

        return {
            "ticker": symbol,
            "name": info.get("shortName") or info.get("longName") or symbol,
            "current_price": round(current_price, 4),
            "currency": info.get("currency") or "USD",
            "previous_close": round(previous_close, 4) if previous_close else None,
            "day_change_pct": day_change_pct,
            "sector": info.get("sector") or info.get("quoteType") or "N/D",
            "market_cap": info.get("marketCap"),
            "pe_ratio": _safe_float(info.get("trailingPE")),
            "fifty_two_week_high": _safe_float(info.get("fiftyTwoWeekHigh")),
            "fifty_two_week_low": _safe_float(info.get("fiftyTwoWeekLow")),
        }
    except Exception:
        return None


def to_tradingview_symbol(raw_ticker, asset_type=None):
    """Map a Yahoo Finance ticker to a TradingView widget symbol (Coinbase for crypto)."""
    symbol = (raw_ticker or "").strip().upper()
    is_crypto = asset_type == "crypto" or symbol.endswith(("-USD", "-EUR", "-GBP"))
    if is_crypto:
        clean = symbol.replace("-", "")
        if not clean.endswith(("USD", "EUR", "GBP", "USDT")):
            clean = f"{clean}USD"
        return f"COINBASE:{clean}"
    if symbol.endswith(".DE"):
        return f"XETR:{symbol[:-3]}"
    if symbol.endswith(".LS"):
        return f"EURONEXT:{symbol[:-3]}"
    return symbol
