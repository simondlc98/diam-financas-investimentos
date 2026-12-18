# Backend Django

## Estrutura

```text
backend/
├── config/                 # Configuração do projeto Django e URLs globais
├── core/
│   ├── api/                # URLs, views e serializers da API REST
│   ├── management/commands/ # Comandos de gestão Django
│   ├── migrations/         # Histórico do schema da app core
│   ├── services/           # Integrações e lógica de negócio reutilizável
│   ├── tests/              # Testes da aplicação
│   ├── authentication.py   # Autenticação por token
│   └── models.py           # Modelos persistidos
└── manage.py               # CLI do Django
```

`config` contém a configuração do projeto; `core` é a aplicação Django. A API,
os serviços e os testes ficam separados por responsabilidade, mantendo os
modelos e as migrações na mesma aplicação para preservar o seu `app_label`.

Para executar os testes, a partir desta pasta:

```bash
python manage.py test
```
