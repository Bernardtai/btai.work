"""uvx render entry: delegate to timesheet_minutes.py (negative cases exit 1)."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

REJECT_EXIT = 1


def run(input_path: str, output_path: str, theme_id: str) -> int:
    _ = theme_id
    pkg = Path(__file__).resolve().parent
    out = Path(output_path)
    out_dir = out.parent if out.suffix else out
    out_dir.mkdir(parents=True, exist_ok=True)
    cmd = [
        sys.executable,
        str(pkg / "timesheet_minutes.py"),
        "--input",
        str(input_path),
        "--output-dir",
        str(out_dir),
    ]
    proc = subprocess.run(cmd, cwd=str(pkg), capture_output=True, text=True)
    if proc.stdout:
        sys.stdout.write(proc.stdout)
    if proc.stderr:
        sys.stderr.write(proc.stderr)
    rc = int(proc.returncode or 0)
    reject_path = out_dir / "reject.json"
    if reject_path.is_file():
        if out.suffix and out != reject_path:
            shutil.copyfile(reject_path, out)
        try:
            doc = json.loads(reject_path.read_text(encoding="utf-8"))
            if isinstance(doc, dict) and doc.get("ok") is False and doc.get("error"):
                return REJECT_EXIT if rc == 0 else rc
        except (OSError, json.JSONDecodeError):
            return REJECT_EXIT if rc == 0 else rc
    if rc == 0 and "rejected:" in (proc.stderr or ""):
        return REJECT_EXIT
    return rc