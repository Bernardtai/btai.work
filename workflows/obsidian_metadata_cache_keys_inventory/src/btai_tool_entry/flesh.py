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
        str(pkg / 'obsidian_metadata_cache_keys_inventory.py'),
        "--input", str(input_path),
        "--output-dir", str(out_dir),
    ]
    return int(subprocess.run(cmd, cwd=str(pkg)).returncode)
