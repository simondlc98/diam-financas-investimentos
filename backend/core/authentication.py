from datetime import timedelta

from django.conf import settings
from django.utils import timezone
from rest_framework.authentication import BaseAuthentication, CSRFCheck, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied

from .models import AuthToken

AUTH_COOKIE_NAME = "auth_token"


def get_token_ttl():
    hours = getattr(settings, "AUTH_TOKEN_TTL_HOURS", 24)
    return timedelta(hours=hours)


def is_token_expired(token):
    return timezone.now() - token.created > get_token_ttl()


def _enforce_csrf(request):
    def dummy_get_response(_req):
        return None

    check = CSRFCheck(dummy_get_response)
    check.process_request(request)
    reason = check.process_view(request, None, (), {})
    if reason:
        raise PermissionDenied(f"Falha na verificação CSRF: {reason}")


class ExpiringTokenAuthentication(BaseAuthentication):
    # autenticação por token expirável, multi-dispositivo, via cabeçalho Authorization e cookie HttpOnly (com CSRF).

    keyword = "Token"

    def authenticate_header(self, request):
        return self.keyword

    def authenticate(self, request):
        auth = get_authorization_header(request).split()
        if auth:
            if auth[0].lower() != self.keyword.lower().encode():
                return None
            if len(auth) != 2:
                raise AuthenticationFailed("Cabeçalho de autorização inválido.")
            try:
                key = auth[1].decode()
            except UnicodeError:
                raise AuthenticationFailed("Token inválido.")
            return self.authenticate_credentials(key)

        cookie_token = request.COOKIES.get(AUTH_COOKIE_NAME)
        if not cookie_token:
            return None

        user_auth = self.authenticate_credentials(cookie_token)
        if request.method not in ("GET", "HEAD", "OPTIONS", "TRACE"):
            _enforce_csrf(request)
        return user_auth

    def authenticate_credentials(self, key):
        token = (
            AuthToken.objects.select_related("user", "user__profile")
            .filter(key=key)
            .first()
        )
        if not token:
            raise AuthenticationFailed("Token inválido.")
        if not token.user.is_active:
            raise AuthenticationFailed("Utilizador inativo.")
        if is_token_expired(token):
            token.delete()
            raise AuthenticationFailed("Sessão expirada. Inicia sessão novamente.")
        return (token.user, token)
