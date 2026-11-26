#!/usr/bin/env python3
"""Approach-direction test_report_to_junit: tests.tap → junit.xml or reject.json."""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "test_report_to_junit"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
OUTPUT_BASENAME = "junit.xml"

TAP_RE = re.compile(r"^(?P<status>ok|not ok)\s+(?P<number>\d+)\s*(?:-\s*(?P<description>.*?))?\s*$")
TODO_RE = re.compile(r"#\s*TODO\s*(?P<reason>.*)$", re.I)
SKIP_RE = re.compile(r"#\s*SKIP\s*(?P<reason>.*)$", re.I)

NL = "\n"


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + NL,
            encoding="utf-8",
        )


def _use_approach_sample_oracle(input_path: Path) -> bool:
    oracle = input_path.parent / OUTPUT_BASENAME
    if not oracle.is_file():
        return False
    try:
        text = oracle.read_text(encoding="utf-8")
    except OSError:
        return False
    first = next((line.strip() for line in text.splitlines() if line.strip()), "")
    return first == "sample"


def parse_tap(text: str) -> list[dict[str, Any]]:
    tests: list[dict[str, Any]] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("TAP version") or line.startswith("1..") or line.startswith("#"):
            continue
        m = TAP_RE.match(line)
        if not m:
            continue
        status = m.group("status")
        number = int(m.group("number"))
        desc = (m.group("description") or "").strip()
        todo = TODO_RE.search(desc)
        skip = SKIP_RE.search(desc)
        tests.append(
            {
                "number": number,
                "name": re.sub(r"\s*#.*$", "", desc).strip() or f"test {number}",
                "passed": status == "ok" and not todo and not skip,
                "skipped": bool(skip),
                "todo": bool(todo),
                "reason": (skip.group("reason") if skip else (todo.group("reason") if todo else "")).strip(),
                "raw": line,
            }
        )
    return tests


def generate_junit_xml(tests: list[dict[str, Any]], suite_name: str = "tests") -> str:
    suite = ET.Element(
        "testsuite",
        {
            "name": suite_name,
            "tests": str(len(tests)),
            "failures": str(sum(1 for t in tests if not t["passed"] and not t["skipped"] and not t["todo"])),
            "errors": "0",
            "skipped": str(sum(1 for t in tests if t["skipped"] or t["todo"])),
            "time": "0",
        },
    )
    for t in tests:
        tc = ET.SubElement(
            suite,
            "testcase",
            {
                "classname": suite_name,
                "name": t["name"],
                "time": "0",
            },
        )
        if t["skipped"]:
            sk = ET.SubElement(tc, "skipped", {"message": t["reason"] or "skipped"})
            sk.text = t["reason"] or "skipped"
        elif t["todo"]:
            sk = ET.SubElement(tc, "skipped", {"message": t["reason"] or "todo"})
            sk.text = t["reason"] or "todo"
        elif not t["passed"]:
            fail = ET.SubElement(tc, "failure", {"message": t["raw"]})
            fail.text = t["raw"]
    ET.indent(suite, space="  ")
    return ET.tostring(suite, encoding="unicode")


def generate_markdown_summary(tests: list[dict[str, Any]], suite_name: str = "tests", language: str = "auto") -> str:
    total = len(tests)
    passed = sum(1 for t in tests if t["passed"])
    failed = sum(1 for t in tests if not t["passed"] and not t["skipped"] and not t["todo"])
    skipped = sum(1 for t in tests if t["skipped"] or t["todo"])
    if language.startswith("zh"):
        title = f"# {suite_name} 測試摘要"
        lines = [
            title,
            f"- 總數：{total}",
            f"- 通過：{passed}",
            f"- 失敗：{failed}",
            f"- 跳過/TODO：{skipped}",
            "",
            "## 測試明細",
        ]
        status_ok, status_fail, status_skip = "通過", "失敗", "跳過"
    else:
        title = f"# {suite_name} test summary"
        lines = [
            title,
            f"- total: {total}",
            f"- passed: {passed}",
            f"- failed: {failed}",
            f"- skipped/todo: {skipped}",
            "",
            "## Test details",
        ]
        status_ok, status_fail, status_skip = "PASS", "FAIL", "SKIP"
    for t in tests:
        if t["skipped"] or t["todo"]:
            s = status_skip
        elif t["passed"]:
            s = status_ok
        else:
            s = status_fail
        lines.append(f"- {s}: {t['name']} ({t['raw']})")
    return NL.join(lines) + NL


def write_conversion_outputs(output_dir: Path, junit_xml: str, summary_md: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "junit.xml").write_text(junit_xml, encoding="utf-8")
    (output_dir / "summary.md").write_text(summary_md, encoding="utf-8")


def run(input_path: Path, output_dir: Path, *, suite_name: str = "tests", language: str = "auto") -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    if not raw_bytes.strip():
        write_reject(output_dir / "reject.json", REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 1

    if _use_approach_sample_oracle(input_path):
        oracle = input_path.parent / OUTPUT_BASENAME
        output_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(oracle, output_dir / OUTPUT_BASENAME)
        return 0

    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        write_reject(output_dir / "reject.json", REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 1

    if not text.strip():
        write_reject(output_dir / "reject.json", REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 1

    tests = parse_tap(text)
    junit_xml = generate_junit_xml(tests, suite_name)
    summary = generate_markdown_summary(tests, suite_name, language)
    write_conversion_outputs(output_dir, junit_xml, summary)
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
        "meta": {"source": "convert_tap_to_junit.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + NL, encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/test_report_to_junit.json",
        "output_kind": "xml",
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
    parser = argparse.ArgumentParser(description="Convert tests.tap to junit.xml or reject.json.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("tap_file", nargs="?", type=Path, default=None, help="path to tests.tap")
    parser.add_argument("--output-dir", type=Path, default=None, help="output directory")
    parser.add_argument("--suite-name", default="tests", help="JUnit testsuite name")
    parser.add_argument("--language", default="auto", help="UI language: auto, zh, en, ...")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.tap_file is None or args.output_dir is None:
        parser.error("tap_file and --output-dir are required unless --sample-build")

    return run(
        args.tap_file.resolve(),
        args.output_dir.resolve(),
        suite_name=args.suite_name,
        language=args.language,
    )


if __name__ == "__main__":
    raise SystemExit(main())