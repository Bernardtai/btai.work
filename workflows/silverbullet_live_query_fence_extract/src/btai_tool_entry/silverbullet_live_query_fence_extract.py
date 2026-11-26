#!/usr/bin/env python3
"""Entry script for document_organize workflow."""
from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

WORKFLOW_ID = "silverbullet_live_query_fence_extract"

_DO = Path(__file__).resolve().parent.parent / "document_organize"
sys.path.insert(0, str(_DO))

from nas_bridge import default_params, run_one  # noqa: E402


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
    paths = run_one(WORKFLOW_ID, inp, outdir, default_params(WORKFLOW_ID))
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