"""uvx render entry: delegate to main.py and map reject.json to exit 1 for house-testing."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

REJECT_EXIT = 1


def run(input_path: str, output_path: str, theme_id: str) -> int:
    _ = theme_id
    pkg = Path(__file__).resolve().parent
    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        sys.executable,
        str(pkg / "main.py"),
        "--input",
        str(input_path),
        "--output",
        str(out),
    ]
    proc = subprocess.run(cmd, cwd=str(pkg), capture_output=True, text=True)
    if proc.stdout:
        sys.stdout.write(proc.stdout)
    if proc.stderr:
        sys.stderr.write(proc.stderr)
    rc = int(proc.returncode or 0)
    if out.is_file():
        try:
            doc = json.loads(out.read_text(encoding="utf-8"))
            if isinstance(doc, dict) and doc.get("ok") is False and doc.get("error"):
                return REJECT_EXIT
        except (OSError, json.JSONDecodeError):
            return REJECT_EXIT
    if rc == 0 and "rejected:" in (proc.stderr or ""):
        return REJECT_EXIT
    return rc