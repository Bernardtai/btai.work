from __future__ import annotations

import subprocess
import sys
from pathlib import Path


def run(input_path: str, output_path: str, theme_id: str) -> int:
    pkg = Path(__file__).resolve().parent
    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        sys.executable,
        str(pkg / "workflow.py"),
        "--input",
        str(input_path),
        "--output",
        str(out),
        "--theme",
        theme_id,
    ]
    return int(subprocess.run(cmd, cwd=str(pkg)).returncode)

