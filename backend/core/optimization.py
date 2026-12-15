import numpy as np
import pandas as pd
from django.utils import timezone

from .market import sync_stock_history
from .models import PortfolioAsset, StockDailyHistory

HISTORY_STALE_DAYS = 3

RISK_LABELS = {
    "conservative": "Perfil Conservador (Menor Risco)",
    "moderate": "Perfil Moderado (Equilibrado)",
    "aggressive": "Perfil Agressivo (Maior Crescimento)",
}


def _load_close_matrix(tickers):
    """Build a DataFrame of daily EOD close prices from shared StockDailyHistory."""
    rows = (
        StockDailyHistory.objects.filter(ticker__in=tickers)
        .order_by("date")
        .values("ticker", "date", "close_price")
    )
    if not rows:
        return pd.DataFrame()

    df = pd.DataFrame(list(rows))
    df["close_price"] = df["close_price"].astype(float)
    pivot = df.pivot(index="date", columns="ticker", values="close_price")
    pivot = pivot.dropna(axis=1, how="all").ffill().dropna()
    return pivot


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
    """Run Monte Carlo 1-year trajectory simulation with Cholesky + Student-t shocks.

    Uses df_student=5 (standard empirical choice for daily equity returns to capture
    fat tails while preserving finite variance, df > 2) and geometric log-return
    compounding so simulated portfolio values remain strictly positive without clipping.
    """
    n_assets = len(weights)
    # Regularize covariance slightly for numerical stability in Cholesky
    cov_reg = cov_daily + np.eye(n_assets) * 1e-8
    chol = np.linalg.cholesky(cov_reg)

    rng = np.random.default_rng(seed)
    shocks = rng.standard_t(df=df_student, size=(horizon_days, n_simulations, n_assets))
    if df_student > 2:
        # Normalize Student-t to unit variance before applying Cholesky covariance
        shocks = shocks / np.sqrt(df_student / (df_student - 2))

    correlated_shocks = shocks @ chol.T
    # Convert arithmetic mean to log-drift (mu - 0.5 * sigma^2) for geometric compounding
    variances = np.diag(cov_daily)
    log_drift = np.log1p(np.maximum(mean_daily, -0.99)) - 0.5 * variances
    log_returns = log_drift + correlated_shocks
    portfolio_log_returns = np.tensordot(log_returns, weights, axes=([2], [0]))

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
    periods_per_year=252,
    risk_free_rate=0.0,
    sync_missing=False,
):
    """Run in-sample Monte Carlo sampling and pick weights aligned with risk_profile.

    Note: uses historical in-sample mean/covariance and a fixed seed (42) for
    deterministic, reproducible results; results are illustrative, not financial advice.
    """
    clean_tickers = list(dict.fromkeys(t.strip().upper() for t in tickers if t.strip()))
    if sync_missing:
        for ticker in clean_tickers:
            sync_stock_history(ticker)

    close_df = _load_close_matrix(clean_tickers)
    if close_df.empty or close_df.shape[1] < 2 or len(close_df) < 10:
        return None

    returns = close_df.pct_change().dropna()
    if len(returns) < 5:
        return None

    active_tickers = list(returns.columns)
    n_assets = len(active_tickers)

    mean_daily = returns.mean().values
    cov_daily = returns.cov().values
    mean_annual = mean_daily * periods_per_year
    cov_annual = cov_daily * periods_per_year

    rng = np.random.default_rng(42)
    weights_matrix = rng.random((num_portfolios, n_assets))
    weights_matrix /= weights_matrix.sum(axis=1, keepdims=True)

    port_returns = weights_matrix @ mean_annual
    # Vectorized portfolio variance: diag(W @ Cov @ W.T) == sum((W @ Cov) * W, axis=1)
    port_vars = np.sum((weights_matrix @ cov_annual) * weights_matrix, axis=1)
    port_vols = np.sqrt(np.maximum(port_vars, 0.0))
    sharpe_ratios = np.where(
        port_vols > 0, (port_returns - risk_free_rate) / port_vols, 0.0
    )

    min_vol_idx = int(np.argmin(port_vols))
    max_sharpe_idx = int(np.argmax(sharpe_ratios))

    # Aggressive: highest Sharpe among the top 15% highest-return portfolios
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

    last_date = close_df.index[-1]
    if hasattr(last_date, "date"):
        last_date = last_date.date()
    history_stale = (timezone.localdate() - last_date).days > HISTORY_STALE_DAYS

    return {
        "risk_profile": risk_profile,
        "risk_label": RISK_LABELS.get(risk_profile, RISK_LABELS["moderate"]),
        "num_portfolios": num_portfolios,
        "tickers_count": n_assets,
        "history_last_date": last_date.isoformat(),
        "history_stale": history_stale,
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
    """Optimize the user's stock portfolio when at least 2 distinct stocks exist."""
    stock_assets = PortfolioAsset.objects.filter(
        user=user, asset_type=PortfolioAsset.AssetType.STOCK
    )

    grouped = {}
    total_stock_invested = 0.0
    for asset in stock_assets:
        val = float(asset.quantity * asset.purchase_price)
        grouped[asset.ticker] = grouped.get(asset.ticker, 0.0) + val
        total_stock_invested += val

    user_tickers = list(grouped.keys())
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

    current_weights = {
        t: (v / total_stock_invested * 100.0) if total_stock_invested > 0 else 0.0
        for t, v in grouped.items()
    }
    result = run_monte_carlo_optimization(
        tickers=user_tickers,
        risk_profile=risk_profile,
        current_weights_map=current_weights,
        initial_capital=total_stock_invested or 5000.0,
    )
    if not result:
        return None
    result["available"] = True
    result["source"] = "portfolio"
    result["user_stock_count"] = len(user_tickers)
    return result
