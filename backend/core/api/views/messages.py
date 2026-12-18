from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from ...models import UserMessages
from ..serializers.messages import ForumMessageSerializer


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def forum_messages(request):
    # mensagens
    if request.method == "GET":
        messages = UserMessages.objects.filter(message_type="forum")
        serializer = ForumMessageSerializer(messages, many=True)
        return Response({"messages": serializer.data})

    serializer = ForumMessageSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    serializer.save(user=request.user)
    return Response(serializer.data, status=201)
