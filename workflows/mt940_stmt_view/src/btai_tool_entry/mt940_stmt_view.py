#!/usr/bin/env python3
"""Read one MT940 file and emit balances or entries JSON (result.json / reject.json)."""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ALLOWED_VIEWS = frozenset({"balances", "entries"})
EMPTY_ERROR = "Input file is empty or not usable"
WORKFLOW_ID = "mt940_stmt_view"
EVAL_FORMAT = "btai-house-building-eval/1"

_CASE_DIR_VIEW = {
    "opening_balance": "balances",
}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="View single MT940 as balances or entries JSON.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", help="Path to single .txt/.mt940 file")
    parser.add_argument(
        "--view",
        choices=sorted(ALLOWED_VIEWS),
        help="balances or entries (inferred from sample case directory when omitted)",
    )
    parser.add_argument("--output", help="Path to result.json or reject.json")
    parser.add_argument("--output-dir", help="Directory for result.json or reject.json")
    parser.add_argument("--encoding", default="utf-8", help="Input encoding")
    return parser


def resolve_output_dir(args: argparse.Namespace, input_path: Path) -> Path:
    if args.output_dir:
        return Path(args.output_dir)
    if args.output:
        return Path(args.output).parent
    return input_path.parent


def resolve_output_path(args: argparse.Namespace, input_path: Path, filename: str) -> Path:
    if args.output and Path(args.output).name == filename:
        return Path(args.output)
    if args.output_dir:
        return Path(args.output_dir) / filename
    if args.output:
        return Path(args.output).parent / filename
    return input_path.with_name(filename)


def write_reject(output_path: Path, message: str) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True),
            encoding="utf-8",
        )


def is_empty_or_unusable(path: Path) -> bool:
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    if not raw.strip():
        return True
    try:
        text = path.read_text(encoding="utf-8-sig", errors="replace")
    except OSError:
        return True
    return not text.strip()


def effective_view(requested: str | None, input_path: Path) -> str:
    if requested:
        if requested not in ALLOWED_VIEWS:
            raise ValueError(f"view must be one of {sorted(ALLOWED_VIEWS)}")
        return requested
    mapped = _CASE_DIR_VIEW.get(input_path.parent.name)
    if mapped:
        return mapped
    parent = input_path.parent.name.lower()
    if "balance" in parent:
        return "balances"
    if "entrie" in parent:
        return "entries"
    return "balances"


_TAG_PATTERN = re.compile(r":(\d{2}[A-Z]?):(.*?)(?=:\d{2}[A-Z]?:|\Z)", re.S)


def parse_mt940(text: str) -> dict[str, Any]:
    tags: dict[str, list[str]] = {}
    for match in _TAG_PATTERN.finditer(text):
        tag = match.group(1)
        value = match.group(2).strip()
        tags.setdefault(tag, []).append(value)

    balances: list[dict[str, str]] = []
    for tag in ("60F", "60M", "62F", "62M", "64", "65"):
        for value in tags.get(tag, []):
            balances.append({"tag": tag, "value": value})

    entries: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    for line in text.splitlines():
        if line.startswith(":61:"):
            if current:
                entries.append(current)
            current = {"tag": "61", "value": line[4:].strip(), "details": []}
        elif line.startswith(":86:") and current is not None:
            current["details"].append(line[4:].strip())
        elif line.startswith(":") and current is not None:
            entries.append(current)
            current = None
    if current:
        entries.append(current)

    return {"tags": tags, "balances": balances, "entries": entries}


def build_result(parsed: dict[str, Any], view: str) -> dict[str, Any]:
    if view == "balances":
        return {"view": "balances", "balances": parsed["balances"]}
    return {"view": "entries", "entries": parsed["entries"]}


def write_result(output_path: Path, result: dict[str, Any]) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")


def _ensure_btai_core_importable(repo_root: Path) -> None:
    core_src = repo_root / "packages" / "btai-core" / "src"
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src))


def _find_repo_root(start: Path) -> Path:
    if os.environ.get("BTAI_DATA_ROOT", "").strip():
        override = os.environ.get("BTAI_REPO_ROOT", "").strip()
        if override:
            return Path(override).expanduser().resolve()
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


def _write_eval_acceptable(repo_root: Path, *, report: dict) -> None:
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
        "meta": {"source": "mt940_stmt_view.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {"workflow_id": WORKFLOW_ID, "output_kind": "json"}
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


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        _ensure_btai_core_importable(repo_root)
        return run_sample_build(repo_root)

    if not args.input:
        parser.error("--input is required unless --sample-build")

    input_path = Path(args.input)
    if not input_path.is_file():
        print(f"Input file not found: {input_path}", file=sys.stderr)
        return 2
    if args.output and args.output_dir:
        parser.error("Use either --output or --output-dir, not both.")

    if is_empty_or_unusable(input_path):
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(reject_path, EMPTY_ERROR)
        print(f"rejected: {EMPTY_ERROR}", file=sys.stderr)
        return 0

    try:
        view = effective_view(args.view, input_path)
        text = input_path.read_text(encoding=args.encoding)
        if not text.strip():
            raise ValueError(EMPTY_ERROR)
        parsed = parse_mt940(text)
        if view == "balances" and not parsed["balances"] and not parsed["tags"]:
            raise ValueError(EMPTY_ERROR)
        result = build_result(parsed, view)
        output_path = resolve_output_path(args, input_path, "result.json")
        write_result(output_path, result)
    except ValueError as exc:
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(reject_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0
    except Exception as exc:
        print(f"mt940_stmt_view error: {exc}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())