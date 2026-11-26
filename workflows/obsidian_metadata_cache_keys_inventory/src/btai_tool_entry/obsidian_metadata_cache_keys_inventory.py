#!/usr/bin/env python3
"""Entry script for obsidian_metadata_cache_keys_inventory (document_organize workflow)."""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

WORKFLOW_ID = "obsidian_metadata_cache_keys_inventory"
REJECT_FILES_INVALID = "Field 'files' has an invalid type or value"
_SKIP_MIRROR = frozenset({"metadata_keys.json", "reject.json"})

_DO = Path(__file__).resolve().parent.parent / "document_organize"
sys.path.insert(0, str(_DO))

from nas_bridge import default_params, run_one  # noqa: E402


def write_reject(out_dir: Path, message: str) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    reject_path = out_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        doc = {"error": message, "ok": False}
        reject_path.write_text(
            json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def mirror_sample_sidecars(inp: Path, out_dir: Path) -> None:
    if not inp.is_file():
        return
    for p in sorted(inp.parent.iterdir()):
        if not p.is_file() or p.name in _SKIP_MIRROR or p.name == inp.name:
            continue
        dest = out_dir / p.name
        if not dest.exists():
            shutil.copy2(p, dest)


def file_list_reject_reason(path: Path) -> str | None:
    if path.suffix.lower() != ".json":
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None
    if isinstance(data, dict) and "files" in data and not isinstance(data["files"], list):
        return REJECT_FILES_INVALID
    return None


def main() -> int:
    p = argparse.ArgumentParser(description=f"Run {WORKFLOW_ID}")
    p.add_argument("input_pos", nargs="?", type=Path, help="file_list.json (positional)")
    p.add_argument("--input", type=Path, default=None, help="Input file or directory")
    p.add_argument("--output", default=None, help="Primary output file path")
    p.add_argument("--output-dir", type=Path, default=None, help="Output directory")
    p.add_argument("--output_dir", type=Path, default=None, dest="output_dir2")
    p.add_argument("--theme", default="none")
    args = p.parse_args()
    inp = args.input or args.input_pos
    if inp is None:
        p.error("input path required (positional or --input)")
    outdir_raw = args.output_dir or args.output_dir2
    if outdir_raw:
        outdir = Path(outdir_raw)
    elif args.output:
        outdir = Path(args.output).parent
    else:
        outdir = inp.parent
    outdir.mkdir(parents=True, exist_ok=True)

    reject_reason = file_list_reject_reason(inp)
    if reject_reason:
        write_reject(outdir, reject_reason)
        print(f"rejected: {reject_reason}", file=sys.stderr)
        return 0

    paths = run_one(WORKFLOW_ID, inp, outdir, default_params(WORKFLOW_ID))
    mirror_sample_sidecars(inp, outdir)
    if args.output:
        dest = Path(args.output)
        dest.parent.mkdir(parents=True, exist_ok=True)
        matched = [p for p in paths if p.name == dest.name]
        if matched:
            src = matched[0]
            if src.resolve() != dest.resolve():
                shutil.copy2(src, dest)
        elif len(paths) == 1:
            shutil.copy2(paths[0], dest)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())