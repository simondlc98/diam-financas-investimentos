import hashlib
import json

import numpy as np
import pandas as pd
from django.core.cache import cache
from django.utils import timezone

from ..models import MarketQuoteCache, PortfolioAsset, StockDailyHistory, StockSyncMetadata
from .optimization_cache import get_user_mc_cache_version

HISTORY_STALE_DAYS = 3
TRADING_DAYS = 252
OPTIMIZE_CACHE_TTL = 60 * 60 * 4  # duração de 4 horas

RISK_LABELS = {
    "conservative": "Perfil Conservador (Menor Risco)",
    "moderate": "Perfil Moderado (Equilibrado)",
    "aggressive": "Perfil Agressivo (Maior Crescimento)",
}


def load_close_matrix(tickers, *, common_end=False):
    # constrói uma tabela com preços de fecho diário e devolve metadados
    rows = (
        StockDailyHistory.objects.filter(ticker__in=tickers)
        .order_by("date")
        .values("ticker", "date", "close_price")
    )
    if not rows:
        return pd.DataFrame(), None

    df = pd.DataFrame(list(rows))
    df["close_price"] = df["close_price"].astype(float)
    pivot = df.pivot(index="date", columns="ticker", values="close_price")
    pivot = pivot.dropna(axis=1, how="all").sort_index()

    if common_end and not pivot.empty:
        pivot = pivot.loc[:pivot.apply(lambda col: col.last_valid_index()).min()]
        return pivot.ffill(), None

    first_valid = pivot.apply(lambda col: col.first_valid_index())
    earliest_overall = first_valid.min()
    latest_start_ticker = first_valid.idxmax()
    latest_start_date = first_valid.max()
    truncated_by = (
        str(latest_start_ticker)
        if latest_start_date is not None and earliest_overall is not None and latest_start_date > earliest_overall
        else None
    )

    # preenche lacunas no histórico ativo de cada ativo sem remover datas anteriores
    return pivot.ffill(), truncated_by


def daily_returns(prices):
    return prices.pct_change(fill_method=None).dropna(how="all")


def _simulate_t_student_trajectories(
    mean_daily,
    cov_daily,
    weights,
    initial_capital,
    horizon_days=252,
    n_simulations=1000,
    df_student=5,
    seed=42,
):
    # executa uma simulação Monte Carlo de trajetórias para 1 ano com choques de Cholesky e t de Student
    # usa df_student=5 para capturar caudas pesadas nas rentabilidades diárias e composição geométrica ao nível da carteira
    n_assets = len(weights)
    cov_reg = cov_daily + np.eye(n_assets) * 1e-8
    chol = np.linalg.cholesky(cov_reg)

    rng = np.random.default_rng(seed)
    shocks = rng.standard_t(df=df_student, size=(horizon_days, n_simulations, n_assets))
    if df_student > 2:
        shocks = shocks / np.sqrt(df_student / (df_student - 2))

    # choques correlacionados ao nível da carteira e correção de deriva de Itô ao nível da carteira
    correlated_shocks = shocks @ chol.T
    port_shocks = np.tensordot(correlated_shocks, weights, axes=([2], [0]))
    port_mean_daily = float(np.dot(weights, mean_daily))
    port_var_daily = float(weights.T @ cov_daily @ weights)
    port_log_drift = np.log1p(max(port_mean_daily, -0.99)) - 0.5 * port_var_daily

    portfolio_log_returns = port_log_drift + port_shocks
    final_values = initial_capital * np.exp(np.sum(portfolio_log_returns, axis=0))

    p10, p50, p90 = np.percentile(final_values, [10, 50, 90])
    prob_profit = float(np.mean(final_values > initial_capital) * 100.0)

    return {
        "horizon_days": horizon_days,
        "simulations": n_simulations,
        "initial_capital": round(float(initial_capital), 2),
        "p10": round(float(p10), 2),
        "p50": round(float(p50), 2),
        "p90": round(float(p90), 2),
        "prob_profit_pct": round(prob_profit, 1),
    }


def run_monte_carlo_optimization(
    tickers,
    risk_profile="moderate",
    current_weights_map=None,
    initial_capital=5000.0,
    num_portfolios=3000,
    periods_per_year=TRADING_DAYS,
    risk_free_rate=0.0,
):
    # executa amostragem uniforme de Dirichlet por Monte Carlo e escolhe pesos alinhados com risk_profile
    # usa média/covariância histórica dentro da amostra e uma seed fixa (42); os resultados são ilustrativos, não aconselhamento financeiro
    clean_tickers = list(dict.fromkeys(t.strip().upper() for t in tickers if t.strip()))

    close_df, truncated_by = load_close_matrix(clean_tickers)
    if close_df.empty or close_df.shape[1] < 2 or len(close_df) < 10:
        return None

    returns = daily_returns(close_df)
    if len(returns) < 5 or returns.count().min() < 5:
        return None

    active_tickers = list(returns.columns)
    n_assets = len(active_tickers)

    # média e covariância por pares preservam todo o histórico de cada ativo; projeta para PSD antes do Cholesky
    mean_daily = returns.mean().values
    raw_cov = returns.cov().fillna(0.0).values
    eigvals, eigvecs = np.linalg.eigh(raw_cov)
    eigvals = np.maximum(eigvals, 1e-8)
    cov_daily = (eigvecs * eigvals) @ eigvecs.T

    mean_annual = mean_daily * periods_per_year
    cov_annual = cov_daily * periods_per_year

    rng = np.random.default_rng(42)
    # dirichlet(1, ..., 1) amostra uniformemente sobre o simplex de probabilidade
    weights_matrix = rng.dirichlet(np.ones(n_assets), size=num_portfolios)

    port_returns = weights_matrix @ mean_annual
    port_vars = np.sum((weights_matrix @ cov_annual) * weights_matrix, axis=1)
    port_vols = np.sqrt(np.maximum(port_vars, 0.0))
    sharpe_ratios = np.where(
        port_vols > 0, (port_returns - risk_free_rate) / port_vols, 0.0
    )

    min_vol_idx = int(np.argmin(port_vols))
    max_sharpe_idx = int(np.argmax(sharpe_ratios))

    return_threshold = np.percentile(port_returns, 85)
    high_return_candidates = np.where(port_returns >= return_threshold)[0]
    aggressive_idx = int(
        high_return_candidates[np.argmax(sharpe_ratios[high_return_candidates])]
    )

    profile_to_idx = {
        "conservative": min_vol_idx,
        "moderate": max_sharpe_idx,
        "aggressive": aggressive_idx,
    }
    selected_idx = profile_to_idx.get(risk_profile, max_sharpe_idx)
    selected_weights = weights_matrix[selected_idx]

    current_weights_map = current_weights_map or {}

    def build_summary(idx):
        return {
            "expected_return_pct": round(float(port_returns[idx]) * 100, 2),
            "volatility_pct": round(float(port_vols[idx]) * 100, 2),
            "sharpe": round(float(sharpe_ratios[idx]), 3),
        }

    allocations = []
    for ticker, w in sorted(
        zip(active_tickers, selected_weights), key=lambda pair: pair[1], reverse=True
    ):
        suggested_pct = round(float(w) * 100, 2)
        current_pct = round(float(current_weights_map.get(ticker, 0.0)), 2)
        diff = suggested_pct - current_pct
        if not current_weights_map:
            action = "Simulado"
        elif diff > 3.0:
            action = "Acima do atual"
        elif diff < -3.0:
            action = "Abaixo do atual"
        else:
            action = "Em linha"
        allocations.append(
            {
                "ticker": ticker,
                "suggested_weight_pct": suggested_pct,
                "current_weight_pct": current_pct,
                "action": action,
            }
        )

    simulation = _simulate_t_student_trajectories(
        mean_daily=mean_daily,
        cov_daily=cov_daily,
        weights=selected_weights,
        initial_capital=initial_capital if initial_capital > 0 else 5000.0,
    )

    first_date = close_df.index[0]
    last_date = close_df.index[-1]
    if hasattr(first_date, "date"):
        first_date = first_date.date()
    if hasattr(last_date, "date"):
        last_date = last_date.date()
    history_stale = (timezone.localdate() - last_date).days > HISTORY_STALE_DAYS

    return {
        "risk_profile": risk_profile,
        "risk_label": RISK_LABELS.get(risk_profile, RISK_LABELS["moderate"]),
        "num_portfolios": num_portfolios,
        "tickers_count": n_assets,
        "history_start_date": first_date.isoformat(),
        "history_last_date": last_date.isoformat(),
        "history_stale": history_stale,
        "history_truncated_by": truncated_by,
        "recommended": {
            **build_summary(selected_idx),
            "allocations": allocations,
        },
        "benchmarks": {
            "conservative": build_summary(min_vol_idx),
            "moderate": build_summary(max_sharpe_idx),
            "aggressive": build_summary(aggressive_idx),
        },
        "simulation": simulation,
    }


def optimize_for_user(user, risk_profile):
    # otimiza a carteira ativa de ações do utilizador (quantidade > 0), com cache dos resultados
    stock_assets = list(
        PortfolioAsset.objects.filter(
            user=user,
            asset_type=PortfolioAsset.AssetType.STOCK,
            quantity__gt=0,
        ).exclude(ticker="").order_by("ticker")
    )

    current_values = {}
    total_stock_value = 0.0
    cached_quotes = {
        row.ticker: row.data
        for row in MarketQuoteCache.objects.filter(
            ticker__in=[asset.ticker for asset in stock_assets]
        )
        if row.data
    }
    for asset in stock_assets:
        cached = cached_quotes.get(asset.ticker) or (asset.market_snapshot or {})
        unit_price = cached.get("current_price")
        if unit_price is None:
            unit_price = float(asset.purchase_price)
        val = float(asset.quantity) * float(unit_price)
        current_values[asset.ticker] = current_values.get(asset.ticker, 0.0) + val
        total_stock_value += val

    user_tickers = list(current_values.keys())
    if len(user_tickers) < 2:
        return {
            "available": False,
            "user_stock_count": len(user_tickers),
            "required_stock_count": 2,
            "detail": (
                "Otimização indisponível: adiciona pelo menos 2 ações diferentes ao teu "
                "portfólio (cripto, futuros e forex não contam)."
            ),
        }

    latest_sync = (
        StockSyncMetadata.objects.filter(ticker__in=user_tickers)
        .order_by("-last_synced_date")
        .values_list("last_synced_date", flat=True)
        .first()
    )
    key_payload = json.dumps(
        {
            "user_id": user.id,
            "cache_version": get_user_mc_cache_version(user.id),
            "risk_profile": risk_profile,
            "values": {t: round(v, 2) for t, v in sorted(current_values.items())},
            "sync_date": latest_sync.isoformat() if latest_sync else None,
        },
        sort_keys=True,
    )
    cache_key = f"mc_opt:{hashlib.sha256(key_payload.encode()).hexdigest()}"
    cached_result = cache.get(cache_key)
    if cached_result is not None:
        return cached_result

    current_weights = {
        t: (v / total_stock_value * 100.0) if total_stock_value > 0 else 0.0
        for t, v in current_values.items()
    }
    result = run_monte_carlo_optimization(
        tickers=user_tickers,
        risk_profile=risk_profile,
        current_weights_map=current_weights,
        initial_capital=total_stock_value or 5000.0,
    )
    if not result:
        return None
    result["available"] = True
    result["source"] = "portfolio"
    result["user_stock_count"] = len(user_tickers)
    cache.set(cache_key, result, OPTIMIZE_CACHE_TTL)
    return result
