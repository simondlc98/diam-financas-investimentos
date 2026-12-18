from decimal import Decimal

from rest_framework import serializers

from ...models import AssetOperation, PortfolioAsset, UserProfile
from .common import MAX_NUMERIC_VALUE, TICKER_REGEX


class PortfolioAssetSerializer(serializers.ModelSerializer):
    purchase_date = serializers.DateField(read_only=True)
    invested_value = serializers.SerializerMethodField()
    is_manual = serializers.BooleanField(read_only=True)

    def get_invested_value(self, obj):
        return f"{obj.invested_value:.2f}"

    class Meta:
        model = PortfolioAsset
        fields = (
            "id",
            "slug",
            "ticker",
            "tradingview_symbol",
            "name",
            "asset_type",
            "quantity",
            "purchase_price",
            "purchase_date",
            "invested_value",
            "is_manual",
            "market_snapshot",
        )


class OnboardingAssetInputSerializer(serializers.Serializer):
    ticker = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    asset_id = serializers.IntegerField(min_value=1, required=False)
    name = serializers.CharField(max_length=120, required=False, allow_blank=True)
    asset_type = serializers.ChoiceField(
        choices=PortfolioAsset.AssetType.choices,
        required=False,
    )
    operation_type = serializers.ChoiceField(
        choices=AssetOperation.OperationType.choices,
        default=AssetOperation.OperationType.BUY,
    )
    quantity = serializers.DecimalField(
        max_digits=20,
        decimal_places=8,
        min_value=Decimal("0.00000001"),
        max_value=MAX_NUMERIC_VALUE,
    )
    purchase_price = serializers.DecimalField(
        max_digits=20,
        decimal_places=8,
        min_value=Decimal("0.00000001"),
        max_value=MAX_NUMERIC_VALUE,
    )
    executed_at = serializers.DateField(required=False, allow_null=True)
    notes = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")

    def validate_ticker(self, value):
        clean = value.strip().upper()
        if clean and not TICKER_REGEX.match(clean):
            raise serializers.ValidationError("Formato de ticker inválido.")
        return clean

    def validate(self, attrs):
        if not attrs.get("asset_id"):
            attrs.setdefault("asset_type", PortfolioAsset.AssetType.STOCK)
            if not attrs["ticker"] and not attrs.get("name"):
                raise serializers.ValidationError({"name": "Indica o nome do ativo manual."})
        return attrs


class OperationUpdateSerializer(serializers.Serializer):
    operation_type = serializers.ChoiceField(
        choices=AssetOperation.OperationType.choices,
        required=False,
    )
    quantity = serializers.DecimalField(
        max_digits=20,
        decimal_places=8,
        min_value=Decimal("0.00000001"),
        max_value=MAX_NUMERIC_VALUE,
        required=False,
    )
    unit_price = serializers.DecimalField(
        max_digits=20,
        decimal_places=8,
        min_value=Decimal("0.00000001"),
        max_value=MAX_NUMERIC_VALUE,
        required=False,
    )
    executed_at = serializers.DateField(required=False)
    notes = serializers.CharField(max_length=255, required=False, allow_blank=True)


class CompleteOnboardingSerializer(serializers.Serializer):
    risk_profile = serializers.ChoiceField(choices=UserProfile.RiskProfile.choices)
    assets = OnboardingAssetInputSerializer(many=True, required=False, default=list)

    def validate_assets(self, assets):
        if any("asset_id" in item for item in assets):
            raise serializers.ValidationError("Indica apenas novos ativos no onboarding.")
        return assets
