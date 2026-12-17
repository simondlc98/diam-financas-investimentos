from decimal import Decimal

from django.utils import timezone
from rest_framework import generics, serializers
from rest_framework.permissions import IsAuthenticated

from ..models import FinancialTransaction, TransactionCategory


class TransactionCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = TransactionCategory
        fields = ("id", "name", "type")


class FinancialTransactionSerializer(serializers.ModelSerializer):
    category = serializers.PrimaryKeyRelatedField(
        queryset=TransactionCategory.objects.all(),
        pk_field=serializers.IntegerField(min_value=1),
    )
    type = serializers.CharField(source="category.type", read_only=True)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.01"))

    def validate(self, attrs):
        date = attrs.get("date", getattr(self.instance, "date", None))
        if date and date > timezone.localdate():
            raise serializers.ValidationError({"date": "A data do movimento não pode ser posterior a hoje."})
        return attrs

    class Meta:
        model = FinancialTransaction
        fields = ("id", "category", "type", "amount", "date", "description", "created_at")
        read_only_fields = ("id", "created_at")


class TransactionCategoryList(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    queryset = TransactionCategory.objects.all()
    serializer_class = TransactionCategorySerializer


class FinancialTransactionViewMixin:
    permission_classes = [IsAuthenticated]
    serializer_class = FinancialTransactionSerializer

    def get_queryset(self):
        return FinancialTransaction.objects.filter(user=self.request.user).select_related("category")


class FinancialTransactionList(FinancialTransactionViewMixin, generics.ListCreateAPIView):
    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class FinancialTransactionDetail(FinancialTransactionViewMixin, generics.RetrieveUpdateAPIView):
    pass
