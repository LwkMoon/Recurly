# Convenience targets. Every one is a plain command you can run by hand; see the README.
PY ?= python3
VENV ?= .venv
BIN := $(VENV)/bin

.PHONY: install build run dev seed test lint typecheck backup clean

install:            ## create .venv, install the server, install web dependencies
	$(PY) -m venv $(VENV)
	$(BIN)/pip install -e "server[dev]"
	cd web && npm ci

build:              ## build the frontend into web/dist
	cd web && npm run build

run: build          ## build, then serve everything on http://127.0.0.1:8000
	cd server && ../$(BIN)/python -m recurly

dev:                ## API with reload on :8000, Vite on :5173 (run in two terminals: make dev-api / make dev-web)
	@echo "Terminal 1: make dev-api    Terminal 2: make dev-web"

dev-api:
	cd server && RECURLY_RELOAD=1 ../$(BIN)/python -m recurly

dev-web:
	cd web && npm run dev

seed:               ## fill the local database with demo data (demo@recurly.local / demo-password-1)
	cd server && ../$(BIN)/python -m recurly.seed --reset

test:
	cd server && ../$(BIN)/python -m pytest -q

lint:
	cd server && ../$(BIN)/ruff check .
	cd web && npm run lint

typecheck:
	cd web && npm run typecheck

backup:             ## copy the database to ./backups
	$(BIN)/python deploy/backup.py ./backups

clean:
	rm -rf web/dist $(VENV) server/.pytest_cache server/.ruff_cache
