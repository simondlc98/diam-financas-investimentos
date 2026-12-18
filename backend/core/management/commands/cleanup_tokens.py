from django.core.management.base import BaseCommand
from django.utils import timezone

from core.authentication import get_token_ttl
from core.models import AuthToken


class Command(BaseCommand):
    help = "Remove tokens de autenticação expirados da base de dados."

    def handle(self, *args, **options):
        cutoff = timezone.now() - get_token_ttl()
        deleted, _ = AuthToken.objects.filter(created__lt=cutoff).delete()
        self.stdout.write(
            self.style.SUCCESS(f"Tokens expirados removidos: {deleted}")
        )
