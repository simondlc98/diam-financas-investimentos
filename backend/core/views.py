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
    """Return dashboard summary and recent transactions scoped strictly to request.user."""
    user_transactions = Transaction.objects.filter(user=request.user)

    def sum_by_type(entry_type):
        total = user_transactions.filter(entry_type=entry_type).aggregate(
            total=Sum("amount")
        )["total"]
        return total if total is not None else Decimal("0.00")

    income = sum_by_type(Transaction.EntryType.INCOME)
    expenses = sum_by_type(Transaction.EntryType.EXPENSE)
    investments = sum_by_type(Transaction.EntryType.INVESTMENT)
    balance = income - expenses - investments

    recent = user_transactions[:5]
    return Response(
        {
            "user": UserSerializer(request.user).data,
            "summary": {
                "balance": f"{balance:.2f}",
                "income": f"{income:.2f}",
                "expenses": f"{expenses:.2f}",
                "investments": f"{investments:.2f}",
            },
            "recent_transactions": TransactionSerializer(recent, many=True).data,
        }
    )
