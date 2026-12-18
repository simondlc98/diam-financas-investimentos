from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from ...models import FinancialTransaction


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
