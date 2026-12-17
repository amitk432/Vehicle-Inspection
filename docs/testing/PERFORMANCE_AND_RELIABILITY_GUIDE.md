# Performance & Reliability Testing Guide

## 1. Apple Silicon M2 (8 GiB RAM) Execution Constraints

- Playwright configures `workers: 1` and bounded isolated fixtures so concurrent Chromium + FastAPI + AI Worker inference never swaps out memory on 8 GiB unified RAM.
- Heavy AI/ONNX and browser flows execute deterministically against `MockNimServer` and compact synthetic PNG/JPEG fixtures.

## 2. Performance Targets vs Development Benchmark

- **Pilot Target (`D03`/`G3`)**: P95 inspection draft readiness `<= 30s` after final photo arrival on target booth hardware.
- **Read API Target**: P95 `<= 500ms` (excluding image binaries and inference).
- `automation-testing/performance/loadBenchmark.ts` uses `autocannon` against `/api/health`, `/api/dashboard`, `/api/cars`, and `/api/system`, writing JSON telemetry into `reports/performance-metrics.json`. Development runs on macOS M2 measure code/query latency only and do not constitute hardware sizing sign-off (`G3`/`G4`).

## 3. Reliability & Lease Recovery Tests (`tests/reliability/leases-recovery-chaos.spec.ts`)

- Verifies durable SQLite WAL queue retention across API restarts (`restartApi()`).
- Verifies worker kill (`SIGKILL`) recovery without data loss or duplicate finding creation.
- Verifies stale optimistic lock version edits return HTTP `409 Conflict`.
