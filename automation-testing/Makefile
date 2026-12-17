export NEXT_TELEMETRY_DISABLED=1

NPM := npm --prefix .
PW := npx playwright test
TSX := npx tsx
ENV ?= local
BROWSER ?= chrome
HEADLESS ?= true
MODEL ?= all

.PHONY: setup install-browsers lint typecheck \
        test-smoke test-sanity test-regression test-ui test-api test-positive test-negative \
        test-e2e test-database test-contract test-ai test-vision test-image-processing \
        test-privacy test-evidence-integrity test-approval test-model-evaluation \
        test-security test-accessibility test-responsive test-visual test-performance \
        test-reliability test-deployment test-all \
        report-generate report-open email-preview email-report clean

setup:
	npm ci --no-audit --no-fund || npm install --no-audit --no-fund

install-browsers:
	npx playwright install chromium webkit

lint:
	npx eslint src tests reporting performance
	npm run typecheck

typecheck:
	npm run typecheck

test-smoke:
	TEST_ENV=$(ENV) BROWSER=$(BROWSER) HEADLESS=$(HEADLESS) $(PW) tests/smoke

test-sanity:
	TEST_ENV=$(ENV) BROWSER=$(BROWSER) HEADLESS=$(HEADLESS) $(PW) tests/sanity

test-regression:
	TEST_ENV=$(ENV) BROWSER=$(BROWSER) HEADLESS=$(HEADLESS) $(PW) tests/authentication tests/authorization tests/dashboard tests/ingestion tests/connectors tests/vehicle_grouping tests/inspection tests/annotation tests/approval tests/reports tests/settings tests/api tests/database tests/evidence_integrity tests/privacy tests/ai_ml tests/image_processing tests/reliability tests/security

test-ui:
	TEST_ENV=$(ENV) BROWSER=$(BROWSER) HEADLESS=$(HEADLESS) $(PW) tests/smoke tests/authentication tests/authorization tests/dashboard tests/ingestion tests/inspection tests/annotation tests/approval tests/reports tests/settings

test-e2e:
	TEST_ENV=$(ENV) BROWSER=$(BROWSER) HEADLESS=$(HEADLESS) $(PW) tests/e2e

test-api:
	TEST_ENV=$(ENV) $(PW) tests/api

test-positive:
	TEST_ENV=$(ENV) BROWSER=$(BROWSER) HEADLESS=$(HEADLESS) $(PW) --grep "@positive"

test-negative:
	TEST_ENV=$(ENV) BROWSER=$(BROWSER) HEADLESS=$(HEADLESS) $(PW) --grep "@negative"

test-database:
	TEST_ENV=$(ENV) $(PW) tests/database

test-contract:
	TEST_ENV=$(ENV) $(PW) tests/api/openapi-contracts.spec.ts

test-ai:
	TEST_ENV=$(ENV) TEST_MODEL=$(MODEL) $(PW) tests/ai_ml

test-vision:
	TEST_ENV=$(ENV) $(PW) tests/ai_ml tests/image_processing

test-image-processing:
	TEST_ENV=$(ENV) $(PW) tests/image_processing

test-privacy:
	TEST_ENV=$(ENV) $(PW) tests/privacy

test-evidence-integrity:
	TEST_ENV=$(ENV) $(PW) tests/evidence_integrity

test-approval:
	TEST_ENV=$(ENV) $(PW) tests/approval

test-model-evaluation:
	TEST_ENV=$(ENV) $(PW) tests/ai_ml/onnx-governance.spec.ts tests/ai_ml/model-evaluation-synthetic.spec.ts

test-security:
	TEST_ENV=$(ENV) $(PW) tests/security

test-accessibility:
	TEST_ENV=$(ENV) BROWSER=$(BROWSER) HEADLESS=$(HEADLESS) $(PW) tests/accessibility

test-responsive:
	TEST_ENV=$(ENV) BROWSER=$(BROWSER) HEADLESS=$(HEADLESS) $(PW) tests/responsive

test-visual:
	TEST_ENV=$(ENV) BROWSER=$(BROWSER) HEADLESS=$(HEADLESS) $(PW) tests/visual

test-performance:
	TEST_ENV=$(ENV) $(PW) tests/performance
	$(TSX) performance/loadBenchmark.ts

test-reliability:
	TEST_ENV=$(ENV) $(PW) tests/reliability

test-deployment:
	TEST_ENV=$(ENV) $(PW) tests/deployment

test-all:
	TEST_ENV=$(ENV) BROWSER=$(BROWSER) HEADLESS=$(HEADLESS) $(PW)

report-generate:
	$(TSX) reporting/runPipeline.ts
	@if command -v allure >/dev/null 2>&1 && [ -d reports/allure-results ]; then allure generate reports/allure-results --clean -o reports/allure-html; fi

report-open:
	allure open reports/allure-html

email-preview:
	$(TSX) reporting/sendEmail.ts --dry-run

email-report:
	$(TSX) reporting/sendEmail.ts

clean:
	rm -rf reports artifacts test-results playwright-report allure-results allure-report allure-html
