#!/usr/bin/env python3
"""Check ICU placeholders and plural blocks; deliver icu_report.json or reject.json."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "icu_message_check"
EVAL_FORMAT = "btai-house-eval/1"
SCHEMA_ID = "icu_message_check/1"
REJECT_ERROR = "messages.json must be a flat object of string keys"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def braces_balanced(text: str) -> bool:
    depth = 0
    for ch in text:
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth < 0:
                return False
    return depth == 0


def has_unclosed_plural_block(text: str) -> bool:
    idx = 0
    while True:
        pos = text.find("plural", idx)
        if pos == -1:
            return False
        block_start = text.rfind("{", 0, pos)
        if block_start == -1:
            idx = pos + 1
            continue
        depth = 0
        closed = False
        for j in range(block_start, len(text)):
            if text[j] == "{":
                depth += 1
            elif text[j] == "}":
                depth -= 1
                if depth == 0:
                    closed = True
                    break
        if not closed:
            return True
        idx = pos + 1


def issue_for_message(key: str, text: str) -> dict[str, str] | None:
    if has_unclosed_plural_block(text):
        return {"key": key, "kind": "unbalanced_plural"}
    if not braces_balanced(text):
        return {"key": key, "kind": "unbalanced_brace"}
    return None


def load_messages(path: Path) -> dict[str, str]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError(REJECT_ERROR)
    for key, value in raw.items():
        if not isinstance(key, str) or not isinstance(value, str):
            raise ValueError(REJECT_ERROR)
    return raw


def build_icu_report(messages: dict[str, str]) -> dict[str, Any]:
    issues: list[dict[str, str]] = []
    for key, text in messages.items():
        hit = issue_for_message(key, text)
        if hit:
            issues.append(hit)
    return {"schema": SCHEMA_ID, "issues": issues}


def write_reject(output_path: Path, message: str) -> None:
    doc = {"ok": False, "error": message}
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_icu_report(output_path: Path, doc: dict[str, Any]) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run(input_path: Path, output_path: Path) -> int:
    try:
        messages = load_messages(input_path)
    except ValueError as exc:
        if str(exc) == REJECT_ERROR:
            write_reject(output_path, REJECT_ERROR)
            return 0
        print(str(exc), file=sys.stderr)
        return 2
    except (json.JSONDecodeError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        return 2

    write_icu_report(output_path, build_icu_report(messages))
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
        "meta": {"source": "icu_message_check.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/icu_message_check.json",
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
    parser = argparse.ArgumentParser(description="Check ICU placeholders and plural blocks.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to messages.json")
    parser.add_argument("--output", type=Path, default=None, help="Path to icu_report.json or reject.json")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve())


if __name__ == "__main__":
    raise SystemExit(main())