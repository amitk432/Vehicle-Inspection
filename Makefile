export NEXT_TELEMETRY_DISABLED=1
export PIP_DISABLE_PIP_VERSION_CHECK=1

PY := backend/.venv/bin/python
RUFF := backend/.venv/bin/ruff
WEB := npm --prefix frontend

.PHONY: doctor setup models api worker web dev test lint build up down clean \
        studio-setup studio-models studio-api studio-worker studio-web studio-test studio-up studio-down \
        qa-setup qa-lint qa-smoke qa-regression qa-all qa-report qa-email-preview qa-email-send

doctor:
	$(if $(wildcard $(PY)),$(PY),python3) scripts/doctor.py

setup:
	python3 -m venv backend/.venv
	$(PY) -m pip install -r backend/requirements.txt -r backend/requirements-dev.txt
	$(PY) -m pip check
	$(WEB) ci --no-audit --no-fund

models:
	$(PY) backend/scripts/fetch_models.py

api:
	cd backend && umask 077 && .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8088 --no-access-log

worker:
	cd backend && umask 077 && .venv/bin/python -m app.workers

web:
	$(WEB) run dev

dev:
	umask 077 && $(PY) scripts/dev.py

test:
	cd backend && .venv/bin/python -m pytest -q
	$(WEB) run lint
	$(WEB) run typecheck
	$(WEB) test

lint:
	cd backend && .venv/bin/ruff check app tests scripts ../scripts
	$(WEB) run lint
	$(WEB) run typecheck

build:
	$(WEB) run build

up:
	docker compose -p vistudio up -d --build

down:
	docker compose -p vistudio down

clean:
	find . -maxdepth 5 \( -name ".DS_Store" -o -name "__pycache__" -o -name ".pytest_cache" -o -name ".ruff_cache" \) -not -path '*/node_modules/*' -not -path '*/.venv/*' -exec rm -rf {} +
	rm -f frontend/tsconfig.tsbuildinfo

# Compatibility aliases
studio-setup: setup
studio-models: models
studio-api: api
studio-worker: worker
studio-web: web
studio-test: test
studio-up: up
studio-down: down

# Automation Testing Framework (TypeScript + Playwright)
qa-setup:
	cd automation-testing && npm ci && npx playwright install

qa-lint:
	cd automation-testing && npm run lint && npm run typecheck

qa-smoke:
	$(MAKE) -C automation-testing test-smoke

qa-regression:
	$(MAKE) -C automation-testing test-regression

qa-all:
	$(MAKE) -C automation-testing test-all

qa-report:
	cd automation-testing && npm run report:generate && allure generate reports/allure-results --clean -o reports/allure-html

qa-email-preview:
	cd automation-testing && npm run email:preview

qa-email-send:
	cd automation-testing && npm run email:send
