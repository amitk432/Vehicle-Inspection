"""Runtime paths and limits. Everything is overridable by environment for Docker and tests."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DATA_DIR = Path(os.getenv("VI_DATA_DIR", ROOT / "data" / "studio"))
MODELS_DIR = Path(os.getenv("VI_MODELS_DIR", ROOT / "models" / "weights"))
BLOB_DIR = DATA_DIR / "blobs"  # immutable originals, named by sha256
DERIVED_DIR = DATA_DIR / "derived"  # thumbnails, plate-redacted copies, crops
DB_URL = os.getenv("VI_DB_URL", f"sqlite:///{DATA_DIR / 'studio.db'}")

MAX_UPLOAD_BYTES = 40 * 1024 * 1024
MAX_FILES_PER_BATCH = 500
SESSION_HOURS = 12
SECURE_COOKIES = os.getenv("VI_SECURE_COOKIES", "0") == "1"
ALLOWED_ORIGINS = {o for o in os.getenv("VI_ALLOWED_ORIGINS", "http://localhost:3088,http://127.0.0.1:3088").split(",") if o}

NIM_BASE = os.getenv("VI_NIM_BASE", "https://integrate.api.nvidia.com/v1")
NIM_DEFAULT_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b"
# Benchmarked 15 Dec 2026 on booth photos (ADR 0007): all identify the reference car; only Qwen reports
# located damage; Kimi/Step time out or reason past their budget. First one the key can use wins.
NIM_PREFERRED = ["qwen/qwen4-35b-a3b", NIM_DEFAULT_MODEL, "minimaxai/minimax-m3.1-flash", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"]
NIM_MODELS = [NIM_DEFAULT_MODEL]  # replaced per user by the probed list after "Test connection"

for d in (DATA_DIR, BLOB_DIR, DERIVED_DIR):
    d.mkdir(parents=True, exist_ok=True)
