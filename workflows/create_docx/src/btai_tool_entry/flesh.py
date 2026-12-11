from __future__ import annotations

import subprocess
import sys
from pathlib import Path


def run(input_path: str, output_path: str, theme_id: str) -> int:
    pkg = Path(__file__).resolve().parent
    out = Path(output_path)
    out_dir = out.parent if out.suffix else out
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = Path(input_path).stem
    cmd = [
        sys.executable,
        str(pkg / "create_docx.py"),
        "--input",
        str(input_path),
        "--output-dir",
        str(out_dir),
        "--output-stem",
        stem,
        "--theme",
        theme_id,
    ]
    return int(subprocess.run(cmd, cwd=str(pkg)).returncode)

