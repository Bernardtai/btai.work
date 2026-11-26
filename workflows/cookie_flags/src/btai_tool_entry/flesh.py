"""uvx render entry: invoke cookie_flags_planner in-process (no subprocess)."""
from __future__ import annotations

import sys
from pathlib import Path


def run(input_path: str, output_path: str, theme_id: str) -> int:
    _ = theme_id
    pkg = Path(__file__).resolve().parent
    parent = str(pkg)
    if parent not in sys.path:
        sys.path.insert(0, parent)
    import cookie_flags_planner

    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    return int(cookie_flags_planner.run(Path(input_path).resolve(), out.resolve()))