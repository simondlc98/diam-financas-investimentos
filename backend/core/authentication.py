from datetime import timedelta

from django.conf import settings
from django.utils import timezone
from rest_framework.authentication import TokenAuthentication
from rest_framework.exceptions import AuthenticationFailed

AUTH_COOKIE_NAME = "auth_token"


def get_token_ttl():
    hours = getattr(settings, "AUTH_TOKEN_TTL_HOURS", 24)
    return timedelta(hours=hours)


def is_token_expired(token):
    return timezone.now() - token.created > get_token_ttl()


class ExpiringTokenAuthentication(TokenAuthentication):
    """Token authentication that enforces TTL expiration and supports HttpOnly cookies."""

    def authenticate(self, request):
        auth = super().authenticate(request)
        if auth is not None:
            return auth

        cookie_token = request.COOKIES.get(AUTH_COOKIE_NAME)
        if not cookie_token:
            return None
        return self.authenticate_credentials(cookie_token)

    def authenticate_credentials(self, key):
        user, token = super().authenticate_credentials(key)
        if is_token_expired(token):
            token.delete()
            raise AuthenticationFailed("Sessão expirada. Inicia sessão novamente.")
        return (user, token)
