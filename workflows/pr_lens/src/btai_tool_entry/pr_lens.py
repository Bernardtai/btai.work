#!/usr/bin/env python3
"""pr_lens E2E stub: offline diff gate + golden copy (stdlib only)."""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

REJECT_SCHEMA = "pr_lens/reject/1"


def _reject_json_text(reject: dict[str, object]) -> str:
    return json.dumps(reject, ensure_ascii=False, indent=2) + "\n"


def _looks_like_unified_diff(text: str) -> bool:
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        return False
    if lines[0].startswith("diff "):
        return any(ln.startswith("--- ") for ln in lines) and any(ln.startswith("+++ ") for ln in lines)
    return lines[0].startswith("--- ")


def main() -> None:
    ap = argparse.ArgumentParser(description="pr_lens offline stub")
    ap.add_argument("--diff", "--input", dest="diff_path", required=True, help="Unified diff path")
    ap.add_argument("--out", "--output-dir", "--output_dir", dest="out_dir", default="out", help="Output directory")
    args = ap.parse_args()

    diff_path = Path(args.diff_path)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    golden_dir = diff_path.parent

    try:
        diff_text = diff_path.read_text(encoding="utf-8")
    except OSError as exc:
        reject = {"error": str(exc), "ok": False, "schema": REJECT_SCHEMA}
        (out_dir / "reject.json").write_text(
            _reject_json_text(reject),
            encoding="utf-8",
        )
        sys.exit(2)

    if not _looks_like_unified_diff(diff_text):
        reject = {
            "error": "input is not a unified diff (missing ---/+++ hunk headers)",
            "ok": False,
            "schema": REJECT_SCHEMA,
        }
        (out_dir / "reject.json").write_text(
            _reject_json_text(reject),
            encoding="utf-8",
        )
        sys.exit(2)

    for name in ("architecture.graph.json", "walkthrough.md"):
        src = golden_dir / name
        if not src.is_file():
            print(f"missing golden {src}", file=sys.stderr)
            sys.exit(1)
        shutil.copy2(src, out_dir / name)


if __name__ == "__main__":
    main()