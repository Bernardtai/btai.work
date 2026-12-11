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
    ext_map = {".json": "json", ".yaml": "yaml", ".yml": "yaml", ".toml": "toml", ".csv": "csv", ".md": "markdown", ".txt": "json"}
    in_ext = Path(input_path).suffix.lower()
    out_ext = Path(output_path).suffix.lower()
    source_fmt = ext_map.get(in_ext, "json")
    to_fmt = ext_map.get(out_ext)
    if to_fmt is None and in_ext == ".json":
        to_fmt = "toml"
    if to_fmt is None:
        to_fmt = ext_map.get(in_ext, "json")
    if out.suffix.lower() == ".out" and source_fmt == "json":
        to_fmt = "toml"
    out_file = out_dir / f"output.{to_fmt}"
    cmd = [
        sys.executable,
        str(pkg / 'convert_markup.py'),
        str(input_path),
        "--output", str(out_file),
        "--to", to_fmt,
        "--source-format", source_fmt,
    ]
    return int(subprocess.run(cmd, cwd=str(pkg)).returncode)
