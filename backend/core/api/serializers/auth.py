from django.contrib.auth import authenticate
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from ...models import UserProfile
from .common import get_or_create_profile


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
