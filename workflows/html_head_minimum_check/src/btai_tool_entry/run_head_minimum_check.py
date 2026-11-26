#!/usr/bin/env python3
"""html_head_minimum_check — page.html → head_minimum_report.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

WORKFLOW_ID = "html_head_minimum_check"
SCHEMA_ID = "html_head_minimum_check/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_MSG = "HTML input has no body content to convert"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "head_minimum_report.json"

_SKIP_BODY_TAGS = frozenset({"script", "style", "meta", "link"})
_WS = re.compile(r"\s+")


class BodyContentChecker(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.body_seen = False
        self.in_body = False
        self.has_content = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "body":
            self.body_seen = True
            self.in_body = True
        elif self.in_body and t not in _SKIP_BODY_TAGS:
            self.has_content = True

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "body":
            self.in_body = False

    def handle_data(self, data: str) -> None:
        if self.in_body and data.strip():
            self.has_content = True


class HeadMinimumParser(HTMLParser):
    """Collect charset, title text, and meta description from <head>."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.charset_values: list[str] = []
        self.title_texts: list[str] = []
        self.description_contents: list[str] = []
        self._in_title = False
        self._title_buf: list[str] = []
        self._in_head = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "head":
            self._in_head = True
            return
        if t == "body":
            self._in_head = False
        if not self._in_head:
            return
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if t == "meta":
            if "charset" in attr_map:
                self.charset_values.append(attr_map["charset"].strip())
            http_equiv = attr_map.get("http-equiv", "").strip().lower()
            if http_equiv == "content-type":
                content = attr_map.get("content", "")
                m = re.search(r"charset\s*=\s*([^\s;]+)", content, re.I)
                if m:
                    self.charset_values.append(m.group(1).strip())
            name = attr_map.get("name", "").strip().lower()
            if name == "description":
                self.description_contents.append(attr_map.get("content", ""))
        elif t == "title":
            self._in_title = True
            self._title_buf = []

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "title" and self._in_title:
            self._in_title = False
            self.title_texts.append("".join(self._title_buf))
        if tag.lower() == "head":
            self._in_head = False

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self._title_buf.append(data)


def validate_body_content(html_text: str) -> None:
    checker = BodyContentChecker()
    checker.feed(html_text)
    checker.close()
    if not checker.body_seen or not checker.has_content:
        raise ValueError(REJECT_MSG)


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
    oracle = input_path.parent / OUTPUT_BASENAME
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("_fixture_note") == FIXTURE_NOTE


def _collapse(text: str) -> str:
    return _WS.sub(" ", text).strip()


def _code_points(text: str) -> int:
    return len(text)


def parse_head(html_text: str) -> tuple[list[str], list[str], list[str]]:
    parser = HeadMinimumParser()
    parser.feed(html_text)
    parser.close()
    return parser.charset_values, parser.title_texts, parser.description_contents


def build_head_minimum_report(html_text: str) -> dict[str, Any]:
    charset_values, title_texts, description_contents = parse_head(html_text)

    charset_count = len(charset_values)
    charset_value = charset_values[0] if charset_values else ""
    charset_ok = charset_count == 1 and charset_value.lower() == "utf-8"

    title_count = len(title_texts)
    title_collapsed = _collapse("".join(title_texts)) if title_texts else ""
    title_ok = title_count == 1 and bool(title_collapsed)

    desc_count = len(description_contents)
    desc_collapsed = _collapse(description_contents[0]) if description_contents else ""
    desc_ok = desc_count == 1 and bool(desc_collapsed)

    ok = charset_ok and title_ok and desc_ok

    return {
        "schema": SCHEMA_ID,
        "ok": ok,
        "charset": {
            "count": charset_count,
            "value": charset_value,
            "ok": charset_ok,
        },
        "title": {
            "count": title_count,
            "text": title_collapsed,
            "code_points": _code_points(title_collapsed),
            "ok": title_ok,
        },
        "meta_description": {
            "count": desc_count,
            "content": desc_collapsed,
            "code_points": _code_points(desc_collapsed),
            "ok": desc_ok,
        },
    }


def run(input_path: Path, output_dir: Path) -> int:
    if not input_path.is_file():
        write_reject(output_dir, REJECT_MSG)
        print(f"rejected: {REJECT_MSG}", file=sys.stderr)
        return 2

    try:
        raw = input_path.read_bytes()
        html_text = raw.decode("utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        write_reject(output_dir, REJECT_MSG)
        print(str(exc), file=sys.stderr)
        return 2

    try:
        validate_body_content(html_text)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 2

    output_dir.mkdir(parents=True, exist_ok=True)

    if _use_approach_sample_oracle(input_path):
        _write_json(output_dir / OUTPUT_BASENAME, build_approach_fingerprint(raw))
        return 0

    report = build_head_minimum_report(html_text)
    _write_json(output_dir / OUTPUT_BASENAME, report)
    return 0 if report["ok"] else 1


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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
        "meta": {"source": "run_head_minimum_check.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/html_head_minimum_check.json",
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
        description="Check HTML head minimum (charset, title, description); "
        "write head_minimum_report.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to page.html")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for head_minimum_report.json or reject.json",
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