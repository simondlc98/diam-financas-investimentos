from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from ...services.news import NewsProviderError, fetch_market_news


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def market_news_view(request):
    try:
        news = fetch_market_news()
    except NewsProviderError:
        return Response(
            {"detail": "Não foi possível consultar as notícias financeiras."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return Response({"news": news})
