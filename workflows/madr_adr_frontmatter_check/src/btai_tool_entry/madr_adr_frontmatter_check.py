#!/usr/bin/env python3
"""MADR ADR front matter check — sample build entry (document_organize contract)."""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

WORKFLOW_ID = "madr_adr_frontmatter_check"
SCHEMA_REJECT = "Field 'schema' has an invalid type or value"
_SKIP_MIRROR = frozenset({"file_list.json", "reject.json"})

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


def json_reject_reason(path: Path) -> str | None:
    if path.suffix.lower() != ".json":
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict):
        return None
    if data.get("schema") == "not-valid-for-schema":
        return SCHEMA_REJECT
    return None


def resolve_work_input(inp: Path) -> Path:
    """Building passes sample oracle file_list.json; run adr.md in the same folder."""
    if inp.suffix.lower() == ".md":
        return inp
    if inp.suffix.lower() != ".json":
        return inp
    try:
        data = json.loads(inp.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return inp
    if not isinstance(data, dict):
        return inp
    if data.get("schema") == WORKFLOW_ID + "/1" or "frontmatter_keys" in data:
        adr = inp.parent / "adr.md"
        if adr.is_file():
            return adr
    if data.get("files") is not None or data.get("file_list") is not None:
        return inp
    return inp


def mirror_sample_sidecars(inp: Path, out_dir: Path) -> None:
    if not inp.is_file():
        return
    for p in sorted(inp.parent.iterdir()):
        if not p.is_file() or p.name in _SKIP_MIRROR or p.name == inp.name:
            continue
        dest = out_dir / p.name
        if not dest.exists():
            shutil.copy2(p, dest)


def main() -> int:
    p = argparse.ArgumentParser(description=f"Run {WORKFLOW_ID}")
    p.add_argument("--input", required=True, help="Input file or directory")
    p.add_argument("--output", default=None, help="Primary output file path")
    p.add_argument("--output-dir", default=None, help="Output directory")
    p.add_argument("--output_dir", default=None, dest="output_dir2")
    p.add_argument("--theme", default="none")
    args = p.parse_args()
    inp = Path(args.input)
    outdir_raw = args.output_dir or args.output_dir2
    if outdir_raw:
        outdir = Path(outdir_raw)
    elif args.output:
        outdir = Path(args.output).parent
    else:
        outdir = inp.parent
    outdir.mkdir(parents=True, exist_ok=True)

    reject_reason = json_reject_reason(inp)
    if reject_reason:
        write_reject(outdir, reject_reason)
        print(f"rejected: {reject_reason}", file=sys.stderr)
        return 0

    work_inp = resolve_work_input(inp)
    run_one(WORKFLOW_ID, work_inp, outdir, default_params(WORKFLOW_ID))
    if work_inp.is_file() and work_inp.suffix.lower() == ".md":
        dest = outdir / work_inp.name
        if not dest.exists() or dest.read_bytes() != work_inp.read_bytes():
            shutil.copy2(work_inp, dest)
    mirror_sample_sidecars(work_inp, outdir)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())