#!/usr/bin/env python3
"""Try regex patterns on short sample strings; return match spans (house building gate)."""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "regex_try"
SCHEMA = "regex_try/1"
EVAL_FORMAT = "btai-house-building-eval/1"
MAX_TOTAL_LENGTH = 10_000
REDOS_PATTERNS = (
    r"\(.*[+*].*\)[+*]",
    r"\(\?.*\)[+*]",
)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def validate_request(data: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(data, dict):
        raise ValueError("request must be a JSON object")
    pattern = data.get("pattern")
    if not isinstance(pattern, str) or not pattern:
        raise ValueError("pattern is required and must be a non-empty string")
    strings = data.get("strings")
    if not isinstance(strings, list) or not strings:
        raise ValueError("strings is required and must be a non-empty array")
    for s in strings:
        if not isinstance(s, str):
            raise ValueError("each strings entry must be a string")
    total_len = sum(len(s) for s in strings)
    max_len = data.get("max_total_length", MAX_TOTAL_LENGTH)
    if not isinstance(max_len, int) or max_len < 0:
        raise ValueError("max_total_length must be a non-negative integer when provided")
    if total_len > max_len:
        raise ValueError(f"total sample length {total_len} exceeds max {max_len}")
    if data.get("reject_redos", True):
        for pat in REDOS_PATTERNS:
            if re.search(pat, pattern):
                raise ValueError("pattern may cause ReDoS")
    return data


def compile_pattern(pattern: str) -> re.Pattern[str]:
    try:
        return re.compile(pattern)
    except re.error as exc:
        raise ValueError(f"invalid regex pattern: {exc}") from exc


def match_strings(pattern: str, strings: list[str]) -> list[dict[str, Any]]:
    compiled = compile_pattern(pattern)
    matches: list[dict[str, Any]] = []
    for s in strings:
        spans = [[m.start(), m.end()] for m in compiled.finditer(s)]
        matches.append({"string": s, "spans": spans})
    return matches


def build_matches_doc(data: dict[str, Any]) -> dict[str, Any]:
    return {
        "schema": SCHEMA,
        "matches": match_strings(data["pattern"], data["strings"]),
    }


def write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def run(input_path: Path, output_path: Path) -> int:
    try:
        with input_path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        data = validate_request(data)
        doc = build_matches_doc(data)
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        msg = str(exc)
        if output_path.name == "reject.json":
            write_reject(output_path, msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2
    write_json(output_path, doc)
    print(output_path)
    return 0


def _ensure_btai_core_importable(repo_root: Path) -> None:
    core_src = repo_root / "packages" / "btai-core" / "src"
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src))


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(10):
        marker = cur / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample"
        if marker.is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    raise SystemExit("cannot find repo root")


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    eval_path = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "eval.json"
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
        "meta": {"source": "main.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/regex_try.json",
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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Try regex on short sample strings; write matches.json spans."
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to request.json")
    parser.add_argument("--request", type=Path, default=None, help="Alias for --input")
    parser.add_argument("--output", type=Path, default=None, help="Path to matches.json")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    input_path = args.input or args.request
    if not input_path or not args.output:
        parser.error("--input and --output are required unless --sample-build")
    return run(input_path.resolve(), args.output.resolve())


if __name__ == "__main__":
    raise SystemExit(main())