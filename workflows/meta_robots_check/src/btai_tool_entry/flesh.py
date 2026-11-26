from __future__ import annotations

import subprocess
import sys
from pathlib import Path


def run(input_path: str, output_path: str, theme_id: str) -> int:
    _ = theme_id
    pkg = Path(__file__).resolve().parent
    out = Path(output_path)
    out_dir = out.parent if out.suffix else out
    out_dir.mkdir(parents=True, exist_ok=True)
    cmd = [
        sys.executable,
        str(pkg / "meta_robots_check.py"),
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
    if reject_path.is_file() and out.suffix.lower() == ".json" and not out.is_file():
        out.write_text(reject_path.read_text(encoding="utf-8"), encoding="utf-8")
    return rc