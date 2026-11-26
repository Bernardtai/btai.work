"""uvx render entry: run json_schema_compile_report in-process (vendor on sys.path)."""

from __future__ import annotations

import sys
from pathlib import Path

REJECT_EXIT = 1
ZIP_GATE_REJECT_EXIT = 2


def _prepend_vendor(pkg: Path) -> None:
    vendor = pkg / "vendor"
    if not vendor.is_dir():
        return
    entry = str(vendor.resolve())
    if entry not in sys.path:
        sys.path.insert(0, entry)


def run(input_path: str, output_path: str, theme_id: str) -> int:
    _ = theme_id
    pkg = Path(__file__).resolve().parent
    out = Path(output_path)
    out_dir = out.parent if out.suffix else out
    out_dir.mkdir(parents=True, exist_ok=True)
    _prepend_vendor(pkg)
    parent = str(pkg)
    if parent not in sys.path:
        sys.path.insert(0, parent)
    import json_schema_compile_report as jsc

    rc = int(
        jsc.main(
            [
                "--input",
                str(input_path),
                "--output-dir",
                str(out_dir),
            ]
        )
    )
    reject_path = out_dir / "reject.json"
    if reject_path.is_file():
        if rc == 0:
            if out.name == "reject.json":
                return ZIP_GATE_REJECT_EXIT
            return REJECT_EXIT
        return rc
    return rc