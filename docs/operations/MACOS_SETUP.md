# Native Apple Silicon development setup

Verified local development host: Apple M2 ARM64, 8 GiB unified RAM, macOS 27.3 (build 26C62), Python 3.13.5, SQLite 3.54.1, Node 24.5.0, npm 11.5.1. No Docker or dedicated GPU is required for local development.

## 1. Environment preflight
```bash
sw_vers
uname -m
sysctl -n hw.memsize
sysctl -n machdep.cpu.brand_string
df -h .
xcode-select -p
which python3 node || true
```
Expect `arm64`; avoid Rosetta/x86 packages. Pin versions via `.python-version` (`3.13.5`) and `.nvmrc` (`24.5.0`). Run `make setup` to create the isolated `backend/.venv` (`backend/requirements.txt` + `backend/requirements-dev.txt`) and install `frontend/node_modules` via `npm ci`. Keep heavyweight training dependencies out of the development environment.

## 2. Project directories and configuration

Studio v2 runs natively on Apple Silicon (verified on Apple M2 ARM64, 8 GiB unified RAM, macOS 27.3 build 26C62, Python 3.13.5, Node 24.5.0). Runtime data lives in `data/studio/` (`VI_DATA_DIR`), verified ONNX models live in `models/weights/` (`VI_MODELS_DIR`), and local sample images live in `QCD Images/`.

```bash
test -e .env || cp .env.example .env
chmod 600 .env
```

Environment variables (see [.env.example](../../.env.example)):
```dotenv
VI_DATA_DIR=./data/studio
VI_MODELS_DIR=./models/weights
VI_WATCH_ROOTS=.
VI_ALLOWED_ORIGINS=http://localhost:3088,http://127.0.0.1:3088
VI_SECURE_COOKIES=0
VI_SCAN_SECONDS=10
VI_API_URL=http://127.0.0.1:8088
```
Never store the NVIDIA NIM API key in `.env`; enter it per user in Settings → NVIDIA NIM (stored Fernet-encrypted in `data/studio/studio.db`). Add `.env`, `backend/.venv`, `frontend/node_modules`, `data/`, `models/weights/`, and `QCD Images/` to `.gitignore`.

## 3. Studio developer commands (`Makefile`)

```bash
make doctor       # check ARM64/OS/RAM/disk, ONNX providers, models, sample count
make setup        # create backend/.venv + install backend deps + frontend npm ci
make models       # download & SHA-256 verify approved ONNX models into models/weights/
make dev          # run API (127.0.0.1:8088), AI worker, and Next.js UI (127.0.0.1:3088)
make api          # run FastAPI only
make worker       # run single AI worker only (`python -m app.workers`)
make web          # run Next.js frontend only
make test         # run backend pytest + frontend lint, typecheck, and Vitest
make lint         # run Ruff + ESLint + TypeScript typecheck
make build        # run production Next.js build
make up           # build and start Docker Compose stack (CPU-only) on 127.0.0.1:3088
make down         # stop Docker Compose stack
make clean        # remove OS and Python/TS cache files
```
Open `http://127.0.0.1:3088`. On first launch with an empty database, `/login` guides you to create the initial administrator account.

## 4. Model runtime verification
```bash
python - <<'PY'
import platform
print(platform.machine())
try:
    import onnxruntime as ort
    print('ORT providers:', ort.get_available_providers())
except ImportError:
    print('ORT not installed')
try:
    import torch
    print('torch', torch.__version__, 'MPS built', torch.backends.mps.is_built(), 'available', torch.backends.mps.is_available())
except ImportError:
    print('PyTorch not installed')
PY
```
Actual inference smoke test required: load approved model manifest/hash, run one authorized image and log actual provider/output schema; test CPU baseline and optional CoreML provider if supported. MPS is PyTorch backend, not ONNX CUDA; unsupported ops may need CPU fallback, report runtime. No NVIDIA CUDA on MacBook. Apple Vision OCR optional native Swift CLI built from reviewed source with `swiftc`, input trusted plate crop path, JSON candidates; no need to send images online. PaddleOCR portable candidate only if compatible dependency and weights confirmed. Run one model at a time, batch 1, thumbnails lazy, avoid multiple heavyweight dev processes. Monitor Activity Monitor memory pressure/swap, `vm_stat`, `df`; stop training or reduce tiles/batch if memory pressure high. Keep 30 GB reserve suggested, 15 GB tools, 15 GB model cache, 25 GB dataset, 10 GB app data, 5 GB temp; flexible budgets. Development quota, no live long-term retention.

## 5. Troubleshooting
- Architecture mismatch: verify terminal/python/node arm64, recreate venv with native interpreter; no Rosetta workaround without ADR.
- Missing CoreML/MPS: select CPU backend explicitly and record reason; do not mark accelerated when absent.
- OOM: unload model, lower batch/tile, one worker, close optional apps; preserve processing failure and retry; never fake result.
- Permission denied watcher: use allowed directory, grant only necessary macOS Files/Folders permission; do not disable security protections.
- SQLite locked: inspect long transactions, busy timeout, single writer leases, never move DB to network volume.
- Port conflict: choose config port, do not kill unknown process.
- Corrupt image: quarantine and inspect, source bytes unchanged.
- Model unavailable: still run manual review/report; capability banner and reason; no claims of working damage AI.
