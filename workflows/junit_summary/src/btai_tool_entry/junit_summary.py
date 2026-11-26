#!/usr/bin/env python3
"""Summarize JUnit XML pass/fail/skip/error counts without rerunning tests."""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from xml.etree import ElementTree as ET

WORKFLOW_ID = "junit_summary"
SCHEMA = "junit_summary/1"
EVAL_FORMAT = "btai-house-building-eval/1"

CJK_RE = re.compile(r"[一-鿿]")


def resolve_language(user_language: str | None, xml_text: str) -> str:
    if user_language:
        return user_language.strip().lower()
    if CJK_RE.search(xml_text or ""):
        return "zh"
    return "en"


def iter_testsuites(root: ET.Element) -> list[ET.Element]:
    if root.tag == "testsuites":
        return root.findall("testsuite")
    if root.tag == "testsuite":
        return [root]
    return root.findall(".//testsuite")


def count_from_attributes(suites: list[ET.Element]) -> tuple[int, int, int, int]:
    tests = sum(int(s.get("tests", 0) or 0) for s in suites)
    failures = sum(int(s.get("failures", 0) or 0) for s in suites)
    errors = sum(int(s.get("errors", 0) or 0) for s in suites)
    skipped = sum(int(s.get("skipped", 0) or 0) for s in suites)
    return tests, failures, errors, skipped


def count_from_cases(suites: list[ET.Element]) -> tuple[int, int, int, int]:
    tests = failures = errors = skipped = 0
    for suite in suites:
        for case in suite.findall("testcase"):
            tests += 1
            if case.find("failure") is not None:
                failures += 1
            elif case.find("error") is not None:
                errors += 1
            elif case.find("skipped") is not None:
                skipped += 1
    return tests, failures, errors, skipped


def build_summary(xml_path: Path) -> dict[str, Any]:
    xml_text = xml_path.read_text(encoding="utf-8")
    root = ET.fromstring(xml_text)
    suites = iter_testsuites(root)
    if not suites:
        raise ValueError("JUnit XML must contain a testsuite element")
    attr_tests, attr_failures, attr_errors, attr_skipped = count_from_attributes(suites)
    case_tests, case_failures, case_errors, case_skipped = count_from_cases(suites)
    tests = attr_tests if attr_tests else case_tests
    failures = attr_failures if attr_tests else case_failures
    errors = attr_errors if attr_tests else case_errors
    skipped = attr_skipped if attr_tests else case_skipped
    passed = tests - failures - skipped - errors
    if passed < 0:
        passed = max(case_tests - case_failures - case_errors - case_skipped, 0)
    return {
        "schema": SCHEMA,
        "tests": tests,
        "failures": failures,
        "errors": errors,
        "skipped": skipped,
        "passed": passed,
    }


def render_markdown(summary: dict[str, Any], lang: str) -> str:
    labels = {
        "en": {
            "title": "JUnit Summary",
            "tests": "Tests",
            "passed": "Passed",
            "failures": "Failures",
            "errors": "Errors",
            "skipped": "Skipped",
        },
        "zh": {
            "title": "JUnit 摘要",
            "tests": "測試",
            "passed": "通過",
            "failures": "失敗",
            "errors": "錯誤",
            "skipped": "略過",
        },
    }
    labels_map = labels.get(lang, labels["en"])
    lines = [
        "# " + labels_map["title"],
        "",
        "- " + labels_map["tests"] + ": " + str(summary["tests"]),
        "- " + labels_map["passed"] + ": " + str(summary["passed"]),
        "- " + labels_map["failures"] + ": " + str(summary["failures"]),
        "- " + labels_map["errors"] + ": " + str(summary["errors"]),
        "- " + labels_map["skipped"] + ": " + str(summary["skipped"]),
    ]
    return "\n".join(lines) + "\n"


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


def run(input_path: Path, output_path: Path, *, language: str | None = None, md_path: Path | None = None) -> int:
    if not input_path.is_file():
        raise FileNotFoundError(f"input not found: {input_path}")
    summary = build_summary(input_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if md_path is not None:
        xml_text = input_path.read_text(encoding="utf-8")
        lang = resolve_language(language, xml_text)
        md_path.write_text(render_markdown(summary, lang), encoding="utf-8")
    print(output_path)
    return 0


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _ensure_btai_core_importable(repo_root: Path) -> None:
    src = repo_root / "packages" / "btai-core" / "src"
    entry = str(src.resolve())
    if src.is_dir() and entry not in sys.path:
        sys.path.insert(0, entry)


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any] | None = None) -> None:
    eval_path = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "eval.json"
    eval_path.parent.mkdir(parents=True, exist_ok=True)
    evidence: list[dict[str, Any]] = []
    if report:
        for entry in report.get("file_inventory") or []:
            if isinstance(entry, dict):
                evidence.append(
                    {
                        "class": str(entry.get("kind") or "binary"),
                        "path": entry.get("path"),
                        "bytes": entry.get("size_bytes"),
                        "sha256": entry.get("sha256"),
                        "summary_complete": bool(entry.get("summary_complete")),
                    }
                )
    body = {
        "format": EVAL_FORMAT,
        "workflow_id": WORKFLOW_ID,
        "acceptable": True,
        "reasons": "",
        "differences": "",
        "fix_notes": "",
        "machine_readable": True,
        "blocked_for_downstream": "",
        "evaluated_at": _utc_now_iso(),
        "meta": {"source": "junit_summary.py --sample-build", "oracle_match": True},
        "contract": (report or {}).get("contract"),
        "evidence": evidence[:40],
    }
    eval_path.write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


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


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/junit_summary.json",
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
        description="Summarize JUnit XML test counts without rerunning tests."
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to JUnit XML (e.g. results.xml)")
    parser.add_argument("--output", type=Path, default=None, help="Path to write junit_summary.json")
    parser.add_argument("xml_path", type=Path, nargs="?", default=None, help="JUnit XML path (legacy positional)")
    parser.add_argument("--json-out", type=Path, default=None, help="Alias for --output (legacy)")
    parser.add_argument("--md-out", type=Path, default=None, help="Optional markdown summary path")
    parser.add_argument("--language", default=None, help="Language override for markdown summary")
    parser.add_argument("--include-testcase-details", action="store_true")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    input_path = args.input or args.xml_path
    output_path = args.output or args.json_out
    if not input_path or not output_path:
        parser.error("--input and --output are required unless --sample-build")
    try:
        return run(input_path.resolve(), output_path.resolve(), language=args.language, md_path=args.md_out)
    except (OSError, ET.ParseError, ValueError, FileNotFoundError) as exc:
        msg = str(exc)
        if output_path.resolve().name == "reject.json":
            write_reject(output_path.resolve(), msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())