from rest_framework import serializers

from .common import TICKER_REGEX


class StockComparisonSerializer(serializers.Serializer):
    ticker_a = serializers.CharField(max_length=20)
    ticker_b = serializers.CharField(max_length=20)

    def validate(self, attrs):
        for field in ("ticker_a", "ticker_b"):
            ticker = attrs[field].upper()
            if not TICKER_REGEX.fullmatch(ticker):
                raise serializers.ValidationError({field: "Formato de ticker inválido."})
            attrs[field] = ticker
        if attrs["ticker_a"] == attrs["ticker_b"]:
            raise serializers.ValidationError("Seleciona duas ações diferentes.")
        return attrs
