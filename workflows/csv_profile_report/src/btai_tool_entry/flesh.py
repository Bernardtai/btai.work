from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path


def run(input_path: str, output_path: str, theme_id: str) -> int:
    pkg = Path(__file__).resolve().parent
    script = pkg / "generate_profile.py"
    inp = Path(input_path).expanduser().resolve()
    out = Path(output_path).expanduser().resolve()
    out_dir = out.parent if out.suffix else out
    out_dir.mkdir(parents=True, exist_ok=True)
    cmd = [sys.executable, str(script), str(inp), "--output-dir", str(out_dir)]
    if theme_id in ("en", "zh-Hant"):
        cmd.extend(["--locale", theme_id])
    proc = subprocess.run(cmd, cwd=str(pkg))
    rc = int(proc.returncode)
    if rc != 0:
        return rc
    report = out_dir / "report.html"
    summary = out_dir / "profile_summary.json"
    if out.suffix.lower() in {".html", ".htm"} and report.is_file():
        shutil.copy2(report, out)
    return rc