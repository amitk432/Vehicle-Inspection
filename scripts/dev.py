"""Run the three native Studio processes locally: API (:8088), AI worker, and Next.js (:3088)."""

import os
import signal
import socket
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"


@contextmanager
def studio_processes():
    children: list[subprocess.Popen] = []
    try:
        for port in (8088, 3088):
            with socket.socket() as probe:
                probe.bind(("127.0.0.1", port))
        cmds = [
            ([sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8088", "--no-access-log"], BACKEND),
            ([sys.executable, "-m", "app.workers"], BACKEND),
            (["npm", "--prefix", str(FRONTEND), "run", "dev"], ROOT),
        ]
        for cmd, cwd in cmds:
            children.append(subprocess.Popen(cmd, cwd=cwd, start_new_session=True))
        yield children
    finally:
        for child in children:
            try:
                os.killpg(child.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
        for child in children:
            try:
                child.wait(timeout=6)
            except subprocess.TimeoutExpired:
                os.killpg(child.pid, signal.SIGKILL)
                child.wait()


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda *_: sys.exit())
    try:
        with studio_processes() as children:
            print("Vehicle Inspection Studio running at http://127.0.0.1:3088 (Ctrl+C to stop)")
            while all(p.poll() is None for p in children):
                time.sleep(0.4)
            raise SystemExit("A local Studio service stopped unexpectedly.")
    except KeyboardInterrupt:
        pass
    except OSError as exc:
        raise SystemExit(f"Studio startup failed: {exc}") from exc
