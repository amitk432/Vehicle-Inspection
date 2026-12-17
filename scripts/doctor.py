"""Native ARM64/macOS environment diagnostic for Vehicle Inspection Studio. No secrets logged."""

import hashlib
import platform
import shutil
import sqlite3
import subprocess
from importlib.util import find_spec
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    for cmd in ("sw_vers", "uname -m", "xcode-select -p", "node -v", "npm -v", "df -h .", "docker --version"):
        parts = cmd.split()
        if shutil.which(parts[0]):
            subprocess.run(parts, check=False)

    if shutil.which("node"):
        subprocess.run(
            ["node", "-p", 'JSON.stringify({arch: process.arch, ram_gb: +(require("os").totalmem()/1073741824).toFixed(1), cpu: require("os").cpus()[0]?.model})'],
            check=False,
        )

    print("Python:", platform.python_version(), platform.machine(), "| SQLite:", sqlite3.sqlite_version)
    if find_spec("onnxruntime"):
        import onnxruntime as ort
        print("ONNX Runtime providers:", ort.get_available_providers())
    else:
        print("ONNX Runtime: unavailable")

    for pkg in ("cv2", "PIL", "fastapi", "sqlalchemy", "alembic"):
        print(f"  {pkg}:", "ok" if find_spec(pkg) else "missing")

    for rel in ("backend/requirements.txt", "frontend/package-lock.json"):
        p = ROOT / rel
        if p.is_file():
            print(f"sha256 {rel}:", hashlib.sha256(p.read_bytes()).hexdigest()[:16])

    weights_dir = ROOT / "models" / "weights"
    weights = sorted(p.name for p in weights_dir.glob("*")) if weights_dir.is_dir() else []
    print(f"Installed model files ({len(weights)}):", ", ".join(weights) if weights else "none (run `make models`)")

    samples_dir = ROOT / "QCD Images"
    samples = [p for p in samples_dir.glob("*") if p.is_file() and not p.name.startswith(".")] if samples_dir.is_dir() else []
    print(f"Sample images in 'QCD Images': {len(samples)}")

    db_path = ROOT / "data" / "studio" / "studio.db"
    print("Studio DB:", "present" if db_path.is_file() else "not yet created (initializes on first API/worker start)")


if __name__ == "__main__":
    main()
