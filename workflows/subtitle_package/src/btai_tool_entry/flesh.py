from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path


def run(input_path: str, output_path: str, theme_id: str) -> int:
    _ = theme_id
    pkg = Path(__file__).resolve().parent
    script = pkg / "workflow.py"
    inp = Path(input_path).expanduser().resolve()
    out = Path(output_path).expanduser().resolve()
    out_dir = out.parent if out.suffix else out
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = inp.stem
    cmd = [
        sys.executable,
        str(script),
        "--input",
        str(inp),
        "--output-dir",
        str(out_dir),
        "--output_stem",
        stem,
    ]
    proc = subprocess.run(cmd, cwd=str(pkg))
    rc = int(proc.returncode)
    if rc != 0:
        return rc
    primary = out_dir / f"{stem}.srt"
    if out.suffix.lower() == ".srt" and primary.is_file() and primary != out:
        shutil.copy2(primary, out)
    return rc