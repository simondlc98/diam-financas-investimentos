# configuração ASGI do projeto config.
# expõe o objeto executável ASGI como a variável de módulo "application".
# para mais informações: https://docs.djangoproject.com/en/6.1/howto/deployment/asgi/

import os

from django.core.asgi import get_asgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

application = get_asgi_application()
