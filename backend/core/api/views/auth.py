from django.middleware.csrf import get_token
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from ...authentication import AUTH_COOKIE_NAME, get_token_ttl
from ...models import AuthToken
from ..serializers.common import get_or_create_profile
from ..serializers.auth import LoginSerializer, MeUpdateSerializer, RegisterSerializer, UserSerializer


class LoginThrottle(AnonRateThrottle):
    scope = "auth_login"


class RegisterThrottle(AnonRateThrottle):
    scope = "auth_register"


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([RegisterThrottle])
def register_view(request):
    """Register a new Django user without issuing a session token directly."""
    serializer = RegisterSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.save()
    return Response(
        {
            "user": UserSerializer(user).data,
            "detail": "Conta criada com sucesso. Inicia sessão para continuar.",
        },
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([LoginThrottle])
def login_view(request):
    """Authenticate an existing Django user and set an expiring HttpOnly cookie + CSRF token."""
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.validated_data["user"]

    token = AuthToken.objects.create(user=user)
    get_token(request)

    response = Response({"user": UserSerializer(user).data})
    response.set_cookie(
        key=AUTH_COOKIE_NAME,
        value=token.key,
        max_age=int(get_token_ttl().total_seconds()),
        httponly=True,
        samesite="Lax",
        secure=request.is_secure(),
    )
    return response


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout_view(request):
    """Invalidate the current device's auth token and clear the HttpOnly cookie."""
    if isinstance(request.auth, AuthToken):
        request.auth.delete()
    response = Response({"detail": "Sessão terminada."})
    response.delete_cookie(AUTH_COOKIE_NAME, samesite="Lax")
    return response


@api_view(["GET", "PATCH"])
@permission_classes([IsAuthenticated])
def me_view(request):
    """Return or update the authenticated user's profile and risk preference."""
    if request.method == "PATCH":
        serializer = MeUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        validated = serializer.validated_data

        if "risk_profile" in validated:
            profile = get_or_create_profile(request.user)
            profile.risk_profile = validated["risk_profile"]
            profile.save(update_fields=["risk_profile"])

        if "email" in validated:
            request.user.email = validated["email"].strip()
            request.user.save(update_fields=["email"])

    return Response(UserSerializer(request.user).data)
