from django.urls import path

from .transactions import FinancialTransactionDetail, FinancialTransactionList, TransactionCategoryList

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
    path("transaction-categories/", TransactionCategoryList.as_view(), name="transaction-category-list"),
    path("transactions/", FinancialTransactionList.as_view(), name="transaction-list"),
    path("transactions/<int:pk>/", FinancialTransactionDetail.as_view(), name="transaction-detail"),
    path("health/", health, name="health"),
    path("auth/register/", register_view, name="auth-register"),
    path("auth/login/", login_view, name="auth-login"),
    path("auth/logout/", logout_view, name="auth-logout"),
    path("auth/me/", me_view, name="auth-me"),
    path("market/suggestions/", market_suggestions_view, name="market-suggestions"),
    path("market/quote/", market_quote_view, name="market-quote"),
    path("market/refresh/", market_refresh_view, name="market-refresh"),
    path("onboarding/complete/", complete_onboarding_view, name="onboarding-complete"),
    path("dashboard/", dashboard_view, name="dashboard"),
    path("portfolio/symbols/", portfolio_symbols_view, name="portfolio-symbols"),
    path("portfolio/optimize/", portfolio_optimize_view, name="portfolio-optimize"),
    path("assets/", create_asset_view, name="asset-create"),
    path("assets/<slug:slug>/", asset_detail_view, name="asset-detail"),
    path("operations/<int:op_id>/", operation_detail_view, name="operation-detail"),
]
