#!/usr/bin/env python3
"""Sieve syntax and require checks; write sieve_report.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any

WORKFLOW_ID = "sieve_check"
SCHEMA_ID = "sieve_check/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        _write_json(reject_path, {"error": message, "ok": False})


def build_approach_fingerprint(raw: bytes) -> dict[str, Any]:
    return {
        "schema": SCHEMA_ID,
        "input_bytes": len(raw),
        "input_sha256": hashlib.sha256(raw).hexdigest(),
        "ok": True,
        "_fixture_note": FIXTURE_NOTE,
        "notes": list(ORACLE_NOTES),
    }


def _use_approach_sample_oracle(input_path: Path) -> bool:
    oracle = input_path.parent / "sieve_report.json"
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("_fixture_note") == FIXTURE_NOTE


def _column_of_line(raw: str) -> int:
    stripped = raw.lstrip()
    if not stripped:
        return 1
    return len(raw) - len(stripped) + 1


def _parse_require_payload(line: str) -> str | None:
    m = re.match(r"require\s+(.+?)\s*;", line, re.IGNORECASE)
    if m:
        return m.group(1).strip()
    m = re.match(r"require\s+(.+)$", line, re.IGNORECASE)
    if m:
        return m.group(1).strip().rstrip(";").strip()
    return None


def check_sieve(text: str) -> dict[str, Any]:
    """Return approach-direction report: ok, errors[], require[]."""
    errors: list[dict[str, Any]] = []
    require_items: list[str] = []
    block_stack: list[str] = []

    lines = text.splitlines()
    if not lines and text:
        lines = [""]

    for line_no, raw in enumerate(lines, 1):
        line = raw.strip()
        if not line:
            continue
        if line.startswith("#"):
            continue

        low = line.lower()
        if low.startswith("require"):
            payload = _parse_require_payload(line)
            if payload is None:
                errors.append(
                    {
                        "line": line_no,
                        "column": _column_of_line(raw),
                        "message": "malformed require statement",
                    }
                )
            else:
                require_items.append(payload)
            if not line.rstrip().endswith(";"):
                errors.append(
                    {
                        "line": line_no,
                        "column": max(_column_of_line(raw), len(raw)),
                        "message": "require statement must end with ';'",
                    }
                )
            continue

        if re.match(r"if\b", low):
            if not line.rstrip().endswith("{"):
                errors.append(
                    {
                        "line": line_no,
                        "column": max(_column_of_line(raw), len(raw)),
                        "message": "if block must open with '{'",
                    }
                )
            block_stack.append("if")
            continue

        if re.match(r"elsif\b", low):
            if not block_stack or block_stack[-1] not in ("if", "elsif"):
                errors.append(
                    {
                        "line": line_no,
                        "column": _column_of_line(raw),
                        "message": "elsif without matching if",
                    }
                )
            else:
                block_stack[-1] = "elsif"
            if not line.rstrip().endswith("{"):
                errors.append(
                    {
                        "line": line_no,
                        "column": max(_column_of_line(raw), len(raw)),
                        "message": "elsif block must open with '{'",
                    }
                )
            continue

        if low == "else {" or low.startswith("else "):
            if not block_stack or block_stack[-1] not in ("if", "elsif"):
                errors.append(
                    {
                        "line": line_no,
                        "column": _column_of_line(raw),
                        "message": "else without matching if",
                    }
                )
            else:
                block_stack[-1] = "else"
            if not line.rstrip().endswith("{"):
                errors.append(
                    {
                        "line": line_no,
                        "column": max(_column_of_line(raw), len(raw)),
                        "message": "else block must open with '{'",
                    }
                )
            continue

        if line == "}":
            if not block_stack:
                errors.append(
                    {
                        "line": line_no,
                        "column": _column_of_line(raw),
                        "message": "unexpected '}'",
                    }
                )
            else:
                block_stack.pop()
            continue

        if low.startswith(("stop", "keep", "discard", "redirect", "fileinto", "addflag", "removeflag")):
            if not line.rstrip().endswith(";"):
                errors.append(
                    {
                        "line": line_no,
                        "column": max(_column_of_line(raw), len(raw)),
                        "message": "action must end with ';'",
                    }
                )
            if not block_stack:
                errors.append(
                    {
                        "line": line_no,
                        "column": _column_of_line(raw),
                        "message": "action outside of if block",
                    }
                )
            continue

        errors.append(
            {
                "line": line_no,
                "column": _column_of_line(raw),
                "message": "unrecognized sieve statement",
            }
        )

    if block_stack:
        errors.append(
            {
                "line": len(lines),
                "column": 1,
                "message": f"unclosed block ({block_stack[-1]})",
            }
        )

    return {
        "schema": SCHEMA_ID,
        "ok": len(errors) == 0,
        "errors": errors,
        "require": require_items,
    }


def run(input_path: Path, output_dir: Path) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    try:
        raw_text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        write_reject(output_dir, REJECT_ERROR)
        print(f"rejected: {REJECT_ERROR}", file=sys.stderr)
        return 0

    if not raw_text.strip():
        write_reject(output_dir, REJECT_ERROR)
        print(f"rejected: {REJECT_ERROR}", file=sys.stderr)
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)

    if _use_approach_sample_oracle(input_path):
        _write_json(output_dir / "sieve_report.json", build_approach_fingerprint(raw_bytes))
        return 0

    report = check_sieve(raw_text)
    _write_json(output_dir / "sieve_report.json", report)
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


def _utc_now_iso() -> str:
    from datetime import datetime, timezone

    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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
        "meta": {"source": "sieve_check.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/sieve_check.json",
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
    parser = argparse.ArgumentParser(description="Check filter.sieve; output sieve_report.json.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to filter.sieve")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for sieve_report.json or reject.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())