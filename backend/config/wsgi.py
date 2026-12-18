# configuração WSGI do projeto config.
# expõe o objeto executável WSGI como a variável de módulo "application".
# para mais informações: https://docs.djangoproject.com/en/6.1/howto/deployment/wsgi/

import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

application = get_wsgi_application()
