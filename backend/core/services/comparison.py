import logging
from math import isfinite

import pandas as pd
import yfinance as yf
from django.utils import timezone
from yfinance.exceptions import YFTickerMissingError

from .market import _safe_float, sync_stock_history
from .optimization import HISTORY_STALE_DAYS, TRADING_DAYS, daily_returns, load_close_matrix


logger = logging.getLogger(__name__)


class ComparisonProviderError(Exception):
    pass


def _metric(value):
    number = _safe_float(value)
    return number if number is not None and isfinite(number) else None


def fetch_stock_fundamentals(symbol):
    # devolve os fundamentos da ação, preservando separadamente zeros e valores em falta
    try:
        info = yf.Ticker(symbol).info
    except YFTickerMissingError:
        return None
    except Exception as exc:
        logger.warning("yfinance comparison failed for %s: %s", symbol, exc)
        raise ComparisonProviderError from exc

    if not info or not any(info.get(key) for key in ("symbol", "shortName", "longName")):
        return None
    if info.get("quoteType") not in (None, "EQUITY"):
        return None

    return {
        "ticker": symbol,
        "name": info.get("shortName") or info.get("longName") or symbol,
        "currency": info.get("currency"),
        "pe_ratio": _metric(info.get("trailingPE")),
        "market_cap": _metric(info.get("marketCap")),
        "ebitda": _metric(info.get("ebitda")),
        "enterprise_value": _metric(info.get("enterpriseValue")),
    }


def compare_history(tickers):
    # compara ambas as ações nas mesmas datas usando as séries de fecho de mercado do otimizador
    for ticker in tickers:
        sync_stock_history(ticker)
    prices, _ = load_close_matrix(tickers, common_end=True)
    if not set(tickers).issubset(prices.columns):
        return None
    prices = prices[tickers].dropna()
    prices = prices[(prices > 0).all(axis=1)]
    if len(prices) < 10:
        return None

    end = prices.index[-1]
    prices = prices.loc[(pd.Timestamp(end) - pd.DateOffset(months=12)).date():]
    windows = {}
    for months in (1, 3, 6, 12):
        start = (pd.Timestamp(end) - pd.DateOffset(months=months)).date()
        sample = prices.loc[start:]
        if len(sample) < 10:
            continue
        returns = daily_returns(sample)
        annual = returns.mean() * TRADING_DAYS
        volatility = returns.std() * TRADING_DAYS ** 0.5
        drawdown = (sample / sample.cummax() - 1).min()
        windows[months] = {
            "start": sample.index[0].isoformat(),
            "correlation": _metric(returns.corr().iloc[0, 1]),
            "metrics": {
                symbol: {
                    "annual_return": float(annual[symbol] * 100),
                    "volatility": float(volatility[symbol] * 100),
                    "sharpe": float(annual[symbol] / volatility[symbol]) if volatility[symbol] > 0 else None,
                    "drawdown": float(drawdown[symbol] * 100),
                }
                for symbol in tickers
            },
        }
    if not windows:
        return None
    return {
        "stale": (timezone.localdate() - end).days > HISTORY_STALE_DAYS,
        "windows": windows,
        "points": [
            [date.isoformat(), first, second]
            for date, first, second in prices.itertuples(name=None)
        ],
    }
