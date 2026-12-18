from .auth import login_view, logout_view, me_view, register_view
from .comparison import market_compare_view
from .health import health
from .market import market_quote_view, market_refresh_view, market_suggestions_view
from .messages import forum_messages
from .news import market_news_view
from .portfolio import (
    asset_detail_view,
    complete_onboarding_view,
    create_asset_view,
    dashboard_view,
    operation_detail_view,
    portfolio_optimize_view,
    portfolio_symbols_view,
)
from .transactions import monthly_summary, transaction_detail, transactions
