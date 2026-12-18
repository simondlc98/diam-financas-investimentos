from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from ...models import StockComparisonLog
from ..serializers.comparison import StockComparisonSerializer
from ...services.comparison import ComparisonProviderError, compare_history, fetch_stock_fundamentals


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def market_compare_view(request):
    serializer = StockComparisonSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(
            {"detail": "Indica dois símbolos válidos e diferentes.", "errors": serializer.errors},
            status=status.HTTP_400_BAD_REQUEST,
        )

    stocks = []
    for symbol in (serializer.validated_data["ticker_a"], serializer.validated_data["ticker_b"]):
        try:
            stock = fetch_stock_fundamentals(symbol)
        except ComparisonProviderError:
            return Response(
                {"detail": "Não foi possível consultar os dados de mercado.", "ticker": symbol},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        if stock is None:
            return Response(
                {"detail": f"Não foi encontrada uma ação com o símbolo '{symbol}'.", "ticker": symbol},
                status=status.HTTP_404_NOT_FOUND,
            )
        stocks.append(stock)

    history = compare_history([stock["ticker"] for stock in stocks])
    StockComparisonLog.objects.create(user=request.user, **serializer.validated_data)
    return Response({"stocks": stocks, "history": history})
