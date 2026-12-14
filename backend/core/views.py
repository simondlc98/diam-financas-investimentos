from decimal import Decimal

from django.db.models import Sum
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from .models import Transaction
from .serializers import (
    LoginSerializer,
    RegisterSerializer,
    TransactionSerializer,
    UserSerializer,
)


@api_view(["GET"])
@permission_classes([AllowAny])
def health(request):
    """Health-check endpoint to verify the REST API is accepting requests."""
    return Response({"status": "ok"})


@api_view(["POST"])
@permission_classes([AllowAny])
def register_view(request):
    """Register a new Django user and return an auth token."""
    serializer = RegisterSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.save()
    token, _ = Token.objects.get_or_create(user=user)
    return Response(
        {"token": token.key, "user": UserSerializer(user).data},
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
@permission_classes([AllowAny])
def login_view(request):
    """Authenticate an existing Django user and return an auth token."""
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.validated_data["user"]
    token, _ = Token.objects.get_or_create(user=user)
    return Response({"token": token.key, "user": UserSerializer(user).data})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout_view(request):
    """Invalidate the current user's auth token."""
    Token.objects.filter(user=request.user).delete()
    return Response({"detail": "Sessão terminada."})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def me_view(request):
    """Return the authenticated user's profile."""
    return Response(UserSerializer(request.user).data)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def dashboard_view(request):
    """Return asset tracking summary and recent entries scoped strictly to request.user."""
    user_entries = Transaction.objects.filter(user=request.user)

    def sum_by_type(asset_type):
        total = user_entries.filter(entry_type=asset_type).aggregate(
            total=Sum("amount")
        )["total"]
        return total if total is not None else Decimal("0.00")

    stocks = sum_by_type(Transaction.AssetType.STOCK)
    crypto = sum_by_type(Transaction.AssetType.CRYPTO)
    other = sum_by_type(Transaction.AssetType.OTHER)
    total_value = stocks + crypto + other

    recent = user_entries[:5]
    return Response(
        {
            "user": UserSerializer(request.user).data,
            "summary": {
                "total_value": f"{total_value:.2f}",
                "stocks": f"{stocks:.2f}",
                "crypto": f"{crypto:.2f}",
                "other": f"{other:.2f}",
            },
            "recent_transactions": TransactionSerializer(recent, many=True).data,
        }
    )
