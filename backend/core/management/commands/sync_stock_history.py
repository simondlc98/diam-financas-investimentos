from django.core.management.base import BaseCommand

from core.services.market import sync_all_stocks_history


class Command(BaseCommand):
    help = "Sincroniza o histórico diário (fim do dia) das ações via yfinance."

    def add_arguments(self, parser):
        parser.add_argument(
            "--force",
            action="store_true",
            help="Força nova sincronização mesmo que já tenha sido feita hoje.",
        )

    def handle(self, *args, **options):
        result = sync_all_stocks_history(force=options["force"])
        self.stdout.write(
            self.style.SUCCESS(
                f"Sincronizadas: {len(result['synced'])} ({', '.join(result['synced']) or 'nenhuma'}) | "
                f"Ignoradas/em cache hoje: {len(result['skipped'])}"
            )
        )
