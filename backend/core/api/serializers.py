import re
from decimal import Decimal

from django.contrib.auth import authenticate
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from ..models import AssetOperation, PortfolioAsset, UserProfile

TICKER_REGEX = re.compile(r"^[A-Z0-9.\-^=]{1,20}$")
MAX_NUMERIC_VALUE = Decimal("1000000000")


def get_or_create_profile(user):
    cached = getattr(user, "_cached_profile", None)
    if cached is not None:
        return cached
    try:
        profile = user.profile
    except UserProfile.DoesNotExist:
        profile, _ = UserProfile.objects.get_or_create(user=user)
    user._cached_profile = profile
    return profile


class UserSerializer(serializers.ModelSerializer):
    onboarding_completed = serializers.SerializerMethodField()
    risk_profile = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ("id", "username", "email", "onboarding_completed", "risk_profile")

    def get_onboarding_completed(self, obj):
        return get_or_create_profile(obj).onboarding_completed

    def get_risk_profile(self, obj):
        return get_or_create_profile(obj).risk_profile


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6)
    email = serializers.EmailField(required=False, allow_blank=True, default="")

    class Meta:
        model = User
        fields = ("username", "email", "password")

    def validate_username(self, value):
        if User.objects.filter(username=value).exists():
            raise serializers.ValidationError(
                "Não foi possível concluir o registo com os dados fornecidos."
            )
        return value

    def validate_password(self, value):
        validate_password(value)
        return value

    def create(self, validated_data):
        user = User.objects.create_user(
            username=validated_data["username"],
            email=validated_data.get("email", ""),
            password=validated_data["password"],
        )
        UserProfile.objects.create(user=user)
        return user


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        user = authenticate(
            username=attrs.get("username"),
            password=attrs.get("password"),
        )
        if not user:
            raise serializers.ValidationError("Credenciais inválidas.")
        attrs["user"] = user
        return attrs


class MeUpdateSerializer(serializers.Serializer):
    email = serializers.EmailField(required=False, allow_blank=True)
    risk_profile = serializers.ChoiceField(
        choices=UserProfile.RiskProfile.choices,
        required=False,
    )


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
