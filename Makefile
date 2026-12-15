.DEFAULT_GOAL := help

VENV_DIR    := $(CURDIR)/.venv
VENV_PYTHON := $(VENV_DIR)/bin/python

PYTHON := $(shell \
	if [ -x "$(VENV_PYTHON)" ]; then echo "$(VENV_PYTHON)"; \
	elif [ -x "$(CURDIR)/venv/bin/python" ]; then echo "$(CURDIR)/venv/bin/python"; \
	elif [ -x "$(CURDIR)/backend/.venv/bin/python" ]; then echo "$(CURDIR)/backend/.venv/bin/python"; \
	elif [ -x "$(CURDIR)/backend/venv/bin/python" ]; then echo "$(CURDIR)/backend/venv/bin/python"; \
	else command -v python3; fi)

MANAGE := cd backend && "$(PYTHON)" manage.py
NPM    := npm --prefix frontend

.PHONY: help venv install dev up backend frontend makemigrations migrate db sync-stocks shell superuser test build

help: ## Mostra os comandos disponíveis
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-15s\033[0m %s\n", $$1, $$2}'

venv: ## Cria .venv se não existir e mostra como ativar
	@if [ ! -d "$(VENV_DIR)" ]; then \
		echo "A criar ambiente virtual em .venv..."; \
		if command -v uv >/dev/null 2>&1; then \
			uv venv "$(VENV_DIR)" --seed; \
		else \
			python3 -m venv "$(VENV_DIR)"; \
		fi; \
		"$(VENV_PYTHON)" -m pip install -r backend/requirements.txt; \
	else \
		echo "Ambiente virtual já existe em .venv."; \
	fi
	@echo "Para ativar no teu terminal, corre: source .venv/bin/activate"

install: venv ## Instala dependências do backend (.venv) e do frontend
	"$(VENV_PYTHON)" -m pip install -r backend/requirements.txt
	$(NPM) install

dev: ## Arranca Django e React em paralelo
	@trap 'kill 0' INT TERM EXIT; \
	($(MANAGE) runserver) & \
	($(NPM) run dev) & \
	wait

up: migrate dev ## Aplica migrações e arranca Django + React

backend: ## Arranca apenas o servidor Django (runserver)
	$(MANAGE) runserver

frontend: ## Arranca apenas o servidor React (npm run dev)
	$(NPM) run dev

makemigrations: ## Gera novas migrações Django
	$(MANAGE) makemigrations

migrate: ## Aplica migrações pendentes na base de dados
	$(MANAGE) migrate

db: makemigrations migrate ## Gera e aplica migrações (makemigrations + migrate)

sync-stocks: ## Atualiza histórico diário (EOD) das ações via yfinance
	$(MANAGE) sync_stock_history

shell: ## Abre a Django shell
	$(MANAGE) shell

superuser: ## Cria um superutilizador Django
	$(MANAGE) createsuperuser

test: ## Corre os testes do backend, lint e testes do frontend
	$(MANAGE) test
	$(NPM) run lint
	$(NPM) test

build: ## Gera o build de produção do frontend
	$(NPM) run build
