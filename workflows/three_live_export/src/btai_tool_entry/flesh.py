from __future__ import annotations

import subprocess
import sys
from pathlib import Path


def run(input_path: str, output_path: str, theme_id: str) -> int:
    """Simulator `.out` → single PNG + JSON on stdout; else export sample bundle."""
    _ = theme_id
    pkg = Path(__file__).resolve().parent
    out = Path(output_path)
    out_dir = out.parent if out.suffix else out
    out_dir.mkdir(parents=True, exist_ok=True)
    script = pkg / "export_scene.py"
    if out.suffix == ".out":
        png_out = out_dir / "still.png"
        cmd = [
            sys.executable,
            str(script),
            "--input",
            str(input_path),
            "--output-kind",
            "png",
            "--output",
            str(png_out),
        ]
    else:
        cmd = [
            sys.executable,
            str(script),
            "--input",
            str(input_path),
            "--output-dir",
            str(out_dir),
        ]
    return int(subprocess.run(cmd, cwd=str(pkg)).returncode)