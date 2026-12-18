from django.urls import path

from .comparison import market_compare_view
from .finance import monthly_summary, transaction_detail, transactions
from .news import market_news_view
from .views import (
    asset_detail_view,
    complete_onboarding_view,
    create_asset_view,
    dashboard_view,
    health,
    login_view,
    logout_view,
    market_quote_view,
    market_refresh_view,
    market_suggestions_view,
    me_view,
    operation_detail_view,
    portfolio_optimize_view,
    portfolio_symbols_view,
    register_view,
)

urlpatterns = [
    path("transactions/", transactions),
    path("transactions/summary/", monthly_summary, name="monthly-summary"),
    path("transactions/<int:pk>/", transaction_detail),
    path("health/", health, name="health"),
    path("auth/register/", register_view, name="auth-register"),
    path("auth/login/", login_view, name="auth-login"),
    path("auth/logout/", logout_view, name="auth-logout"),
    path("auth/me/", me_view, name="auth-me"),
    path("market/suggestions/", market_suggestions_view, name="market-suggestions"),
    path("market/quote/", market_quote_view, name="market-quote"),
    path("market/compare/", market_compare_view, name="market-compare"),
    path("market/news/", market_news_view, name="market-news"),
    path("market/refresh/", market_refresh_view, name="market-refresh"),
    path("onboarding/complete/", complete_onboarding_view, name="onboarding-complete"),
    path("dashboard/", dashboard_view, name="dashboard"),
    path("portfolio/symbols/", portfolio_symbols_view, name="portfolio-symbols"),
    path("portfolio/optimize/", portfolio_optimize_view, name="portfolio-optimize"),
    path("assets/", create_asset_view, name="asset-create"),
    path("assets/<slug:slug>/", asset_detail_view, name="asset-detail"),
    path("operations/<int:op_id>/", operation_detail_view, name="operation-detail"),
]
