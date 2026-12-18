from django.contrib import admin

from .models import (
    AssetOperation,
    AuthToken,
    MarketQuoteCache,
    PortfolioAsset,
    StockDailyHistory,
    StockSyncMetadata,
    UserProfile,
)


@admin.register(UserProfile)
class UserProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "risk_profile", "onboarding_completed", "completed_at")
    list_filter = ("risk_profile", "onboarding_completed")
    search_fields = ("user__username", "user__email")


@admin.register(PortfolioAsset)
class PortfolioAssetAdmin(admin.ModelAdmin):
    list_display = ("user", "ticker", "asset_type", "quantity", "purchase_price", "tradingview_symbol")
    list_filter = ("asset_type",)
    search_fields = ("user__username", "ticker", "name")


@admin.register(AssetOperation)
class AssetOperationAdmin(admin.ModelAdmin):
    list_display = ("asset", "operation_type", "quantity", "unit_price", "executed_at")
    list_filter = ("operation_type", "executed_at")
    search_fields = ("asset__ticker", "asset__user__username", "notes")


@admin.register(StockDailyHistory)
class StockDailyHistoryAdmin(admin.ModelAdmin):
    list_display = ("ticker", "date", "close_price", "volume")
    list_filter = ("ticker",)
    search_fields = ("ticker",)


@admin.register(StockSyncMetadata)
class StockSyncMetadataAdmin(admin.ModelAdmin):
    list_display = ("ticker", "last_synced_date", "updated_at")
    search_fields = ("ticker",)


@admin.register(MarketQuoteCache)
class MarketQuoteCacheAdmin(admin.ModelAdmin):
    list_display = ("ticker", "updated_at")
    search_fields = ("ticker",)


@admin.register(AuthToken)
class AuthTokenAdmin(admin.ModelAdmin):
    list_display = ("user", "created")
    search_fields = ("user__username",)
