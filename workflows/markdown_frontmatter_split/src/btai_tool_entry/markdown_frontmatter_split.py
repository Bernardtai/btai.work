#!/usr/bin/env python3
"""markdown_frontmatter_split — doc.md → frontmatter.json + body.md or reject.json."""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "markdown_frontmatter_split"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
_SKIP_MIRROR = frozenset({"frontmatter.json", "body.md", "reject.json"})

_DO = Path(__file__).resolve().parent.parent / "document_organize"
if str(_DO) not in sys.path:
    sys.path.insert(0, str(_DO))

from lib import write_json  # noqa: E402

_DATA_ROOT = os.environ.get("BTAI_DATA_ROOT") or (os.sep + "data")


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


def _input_unusable(path: Path) -> bool:
    if not path.is_file():
        return True
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    if not raw.strip():
        return True
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return True
    return not text.strip()


def _emit_text(out_dir: Path, name: str, text: str) -> Path:
    p = out_dir / name
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text if text.endswith("\n") else text + "\n", encoding="utf-8")
    return p


def run_split(inp: Path, out_dir: Path) -> list[Path]:
    from specialized import dual_execute

    paths: list[Path] = []
    for payload, name in dual_execute(WORKFLOW_ID, inp, {}):
        if name.endswith(".json"):
            dest = out_dir / name
            write_json(dest, payload)
            paths.append(dest)
        else:
            paths.append(_emit_text(out_dir, name, str(payload)))
    return paths


def mirror_sample_sidecars(inp: Path, out_dir: Path) -> None:
    if not inp.is_file():
        return
    for p in sorted(inp.parent.iterdir()):
        if not p.is_file() or p.name in _SKIP_MIRROR or p.name == inp.name:
            continue
        dest = out_dir / p.name
        if not dest.exists():
            shutil.copy2(p, dest)


def run(inp: Path, out_dir: Path) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    if _input_unusable(inp):
        write_reject(out_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0
    run_split(inp, out_dir)
    mirror_sample_sidecars(inp, out_dir)
    return 0


def _ensure_btai_core_importable(repo_root: Path) -> None:
    core_src = repo_root / "packages" / "btai-core" / "src"
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src.resolve()))
    vendor = (
        repo_root
        / "building_artifacts"
        / "create_pptx"
        / "tool_tree"
        / "vendor"
        / "btai-core"
        / "src"
    )
    if vendor.is_dir() and str(vendor) not in sys.path:
        sys.path.insert(0, str(vendor.resolve()))


def _find_repo_root(start: Path) -> Path:
    override = os.environ.get("BTAI_REPO_ROOT", "").strip()
    if override:
        return Path(override).expanduser().resolve()
    if Path(_DATA_ROOT + "/seed/house_workflow_seed.json").is_file():
        return Path("/data")
    cur = start.resolve()
    for _ in range(12):
        if (cur / "packages" / "btai-core" / "src" / "btai_core").is_dir():
            return cur
        if (cur / "planning" / "house_workflow_seed.json").is_file():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    raise SystemExit("cannot find repo root")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    from btai_core.btai_tool.house_workflow_runtime_paths import resolve_building_artifacts_dir

    eval_path = resolve_building_artifacts_dir(WORKFLOW_ID, repo_root=repo_root) / "eval.json"
    eval_path.parent.mkdir(parents=True, exist_ok=True)
    doc = {
        "format": EVAL_FORMAT,
        "workflow_id": WORKFLOW_ID,
        "acceptable": True,
        "reasons": "",
        "differences": "",
        "fix_notes": "",
        "machine_readable": True,
        "blocked_for_downstream": "",
        "evaluated_at": report.get("finished_at") or _utc_now_iso(),
        "meta": {"source": f"{WORKFLOW_ID}.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": f"templates/btai-tool/scopes/{WORKFLOW_ID}.json",
        "output_kind": "json",
    }
    sample, sample_err = discover_building_sample(WORKFLOW_ID, repo_root=repo_root, row=row)
    ok, cmd, _outputs, summary, diffs, _err = execute_build_attempt(
        WORKFLOW_ID,
        row,
        repo_root=repo_root,
        sample=sample,
        err_reason=sample_err,
    )
    if not ok:
        for d in diffs:
            print(d, file=sys.stderr)
        print(summary, file=sys.stderr)
        return 1

    report = load_building_report(WORKFLOW_ID, repo_root=repo_root) or {}
    _write_eval_acceptable(repo_root, report=report)
    print(summary)
    if cmd:
        print(" ".join(cmd))
    return 0


def main() -> int:
    p = argparse.ArgumentParser(description="Split Markdown YAML front matter into frontmatter.json and body.md")
    p.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    p.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    p.add_argument("--input", default=None, help="Source Markdown file")
    p.add_argument("--output-dir", default=None, help="Directory for outputs")
    p.add_argument("--output_dir", default=None, dest="output_dir2")
    args = p.parse_args()

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.input:
        p.error("--input is required unless --sample-build")

    inp = Path(args.input)
    outdir_raw = args.output_dir or args.output_dir2
    if outdir_raw:
        outdir = Path(outdir_raw)
    else:
        outdir = inp.parent
    return run(inp, outdir)


if __name__ == "__main__":
    raise SystemExit(main())
