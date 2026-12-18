from calendar import monthrange
from datetime import date
from decimal import Decimal

from django.db.models import Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from ..models import FinancialTransaction, TransactionCategory


class TransactionSerializer(serializers.ModelSerializer):
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))

    class Meta:
        model = FinancialTransaction
        fields = ["id", "category", "amount", "date", "description"]

    def validate_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError("Escolhe uma data até hoje.")
        return value


class MonthlySummaryParameters(serializers.Serializer):
    year = serializers.IntegerField(min_value=1, max_value=9999)
    month = serializers.IntegerField(min_value=1, max_value=12)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def monthly_summary(request):
    parameters = MonthlySummaryParameters(data=request.query_params)
    parameters.is_valid(raise_exception=True)
    year = parameters.validated_data["year"]
    month = parameters.validated_data["month"]
    start = date(year, month, 1)
    end = date(year, month, monthrange(year, month)[1])

    totals = (
        FinancialTransaction.objects.filter(user=request.user, date__range=(start, end))
        .values("category_id", "category__name", "category__kind")
        .annotate(amount=Sum("amount"))
        .order_by("category_id")
    )
    income = expense = Decimal("0.00")
    categories = []
    for row in totals:
        amount = row["amount"].quantize(Decimal("0.01"))
        if row["category__kind"] == TransactionCategory.Kind.INCOME:
            income += amount
        elif row["category__kind"] == TransactionCategory.Kind.EXPENSE:
            expense += amount
            categories.append({
                "id": row["category_id"],
                "name": row["category__name"],
                "amount": amount,
            })

    for category in categories:
        category["percentage"] = format(category["amount"] / expense * 100, ".2f")
        category["amount"] = format(category["amount"], ".2f")

    return Response({
        "year": year,
        "month": month,
        "income": format(income, ".2f"),
        "expense": format(expense, ".2f"),
        "balance": format(income - expense, ".2f"),
        "categories": categories,
    })


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def transactions(request):
    if request.method == "GET":
        rows = FinancialTransaction.objects.filter(user=request.user)
        return Response({
            "categories": TransactionCategory.objects.values("id", "kind", "name"),
            "transactions": TransactionSerializer(rows, many=True).data,
        })
    serializer = TransactionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    serializer.save(user=request.user)
    return Response(serializer.data, status=201)


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([IsAuthenticated])
def transaction_detail(request, pk):
    row = get_object_or_404(FinancialTransaction, pk=pk, user=request.user)
    if request.method == "GET":
        return Response(TransactionSerializer(row).data)
    if request.method == "DELETE":
        row.delete()
        return Response(status=204)
    serializer = TransactionSerializer(row, data=request.data, partial=True)
    serializer.is_valid(raise_exception=True)
    serializer.save()
    return Response(serializer.data)
