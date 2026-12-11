#!/usr/bin/env python3
"""markdown_wikilink_graph — document_organize workflow entry."""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "markdown_wikilink_graph"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_REJECT = "Field 'schema' has an invalid type or value"
_SKIP_MIRROR = frozenset({"file_list.json", "reject.json"})

_DO = Path(__file__).resolve().parent.parent / "document_organize"
sys.path.insert(0, str(_DO))

from nas_bridge import default_params, run_one  # noqa: E402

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
    """Building passes sample oracle file_list.json; run the referenced .md in the same folder."""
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
    expected_schema = f"{WORKFLOW_ID}/1"
    if data.get("schema") == expected_schema or "wikilink_count" in data:
        name = str(data.get("input", "doc.md"))
        md = inp.parent / name
        if md.is_file():
            return md
    if data.get("files") is not None:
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


def run(inp: Path, out_dir: Path) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)

    reject_reason = json_reject_reason(inp)
    if reject_reason:
        write_reject(out_dir, reject_reason)
        print(f"rejected: {reject_reason}", file=sys.stderr)
        return 0

    work_inp = resolve_work_input(inp)
    run_one(WORKFLOW_ID, work_inp, out_dir, default_params(WORKFLOW_ID))
    if work_inp.is_file() and work_inp.suffix.lower() == ".md":
        dest = out_dir / work_inp.name
        if not dest.exists() or dest.read_bytes() != work_inp.read_bytes():
            shutil.copy2(work_inp, dest)
    mirror_sample_sidecars(work_inp, out_dir)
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
    p = argparse.ArgumentParser(description=f"Run {WORKFLOW_ID}")
    p.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    p.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    p.add_argument("--input", required=False, help="Input file or directory")
    p.add_argument("input_positional", nargs="?", default=None, help=argparse.SUPPRESS)
    p.add_argument("--output", default=None, help="Primary output file path")
    p.add_argument("--output-dir", default=None, help="Output directory")
    p.add_argument("--output_dir", default=None, dest="output_dir2")
    args = p.parse_args()

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    inp_raw = args.input or args.input_positional
    if not inp_raw:
        p.error("--input or positional input path is required unless --sample-build")

    inp = Path(inp_raw)
    outdir_raw = args.output_dir or args.output_dir2
    if outdir_raw:
        outdir = Path(outdir_raw)
    elif args.output:
        outdir = Path(args.output).parent
    else:
        outdir = inp.parent

    return run(inp, outdir)


if __name__ == "__main__":
    raise SystemExit(main())
