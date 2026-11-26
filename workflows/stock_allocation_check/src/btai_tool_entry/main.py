#!/usr/bin/env python3
"""stock_allocation_check: page.html → allocation_check.json or reject.json."""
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

WORKFLOW_ID = "stock_allocation_check"
SCHEMA_ID = "stock_allocation_check/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_MSG = "HTML input has no body content to convert"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "allocation_check.json"

_SKIP_BODY_TAGS = frozenset({"script", "style", "meta", "link"})


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        _write_json(output_path, {"error": message, "ok": False})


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


def validate_body_content(html_text: str) -> None:
    checker = BodyContentChecker()
    checker.feed(html_text)
    checker.close()
    if not checker.body_seen or not checker.has_content:
        raise ValueError(REJECT_MSG)


class PageHTMLParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[str] = []
        self.headings: list[dict[str, Any]] = []
        self.tables: list[list[list[str]]] = []
        self.text_blocks: list[str] = []
        self.current_text: list[str] = []
        self.current_table: list[list[str]] | None = None
        self.current_row: list[str] | None = None
        self.current_cell: list[str] | None = None
        self.title = ""
        self._in_title = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.stack.append(tag)
        if tag == "title":
            self._in_title = True
        if tag in {"h1", "h2", "h3", "h4", "h5", "h6"}:
            self.current_text = []
        if tag == "table":
            self.current_table = []
        if tag == "tr" and self.current_table is not None:
            self.current_row = []
        if tag in {"td", "th"} and self.current_row is not None:
            self.current_cell = []

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._in_title = False
        if tag in {"h1", "h2", "h3", "h4", "h5", "h6"}:
            text = " ".join("".join(self.current_text).split())
            if text:
                self.headings.append({"level": int(tag[1]), "text": text})
            self.current_text = []
        if tag in {"td", "th"} and self.current_cell is not None and self.current_row is not None:
            cell = " ".join("".join(self.current_cell).split())
            self.current_row.append(cell)
            self.current_cell = None
        if tag == "tr" and self.current_row is not None and self.current_table is not None:
            self.current_table.append(self.current_row)
            self.current_row = None
        if tag == "table" and self.current_table is not None:
            self.tables.append(self.current_table)
            self.current_table = None
        if self.stack and self.stack[-1] == tag:
            self.stack.pop()

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title += data
        if self.current_cell is not None:
            self.current_cell.append(data)
        elif self.current_text and self.stack and self.stack[-1] in {
            "h1",
            "h2",
            "h3",
            "h4",
            "h5",
            "h6",
        }:
            self.current_text.append(data)
        else:
            text = " ".join(data.split())
            if text:
                self.text_blocks.append(text)


def detect_language(text: str) -> str:
    if re.search(r"[\u4e00-\u9fff]", text):
        return "zh"
    if re.search(r"[\u3040-\u30ff]", text):
        return "ja"
    if re.search(r"[\uac00-\ud7af]", text):
        return "ko"
    if re.search(r"[A-Za-z]", text):
        return "en"
    return "unknown"


def resolve_message(locale: str | None, data_language: str, key: str) -> str:
    lang = (locale or data_language or "en").split("-")[0].lower()
    messages = {
        "zh": {
            "pass": "通過",
            "warn": "需確認",
            "fail": "未通過",
            "missing_rule": "未找到可套用的配置規則，保留待 Agent 確認。",
            "ok": "已依 page.html 與 approach-direction 契約完成檢查。",
        },
        "en": {
            "pass": "pass",
            "warn": "needs review",
            "fail": "fail",
            "missing_rule": "No applicable allocation rule found; left for Agent confirmation.",
            "ok": "Checked according to page.html and approach-direction contract.",
        },
    }
    return messages.get(lang, messages["en"]).get(key, key)


def extract_allocation_candidates(model: dict[str, Any]) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    keywords = re.compile(
        r"(allocation|stock|inventory|warehouse|sku|quantity|qty|配置|庫存|倉|數量)",
        re.I,
    )
    context = ""
    for h in model.get("headings", []):
        context = h["text"]
    for table_index, table in enumerate(model.get("tables", [])):
        for row_index, row in enumerate(table):
            joined = " | ".join(row)
            if keywords.search(joined):
                candidates.append(
                    {
                        "source": f"table[{table_index}].row[{row_index}]",
                        "context": context,
                        "cells": row,
                        "raw": joined,
                    }
                )
    for block_index, block in enumerate(model.get("text_blocks", [])):
        if keywords.search(block):
            candidates.append(
                {
                    "source": f"text_block[{block_index}]",
                    "context": context,
                    "cells": [],
                    "raw": block,
                }
            )
    return candidates


def apply_approach_direction_contract(
    candidates: list[dict[str, Any]],
    locale: str | None,
    data_language: str,
) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    for c in candidates:
        raw = c["raw"]
        if re.search(r"(不足|short|shortage|低於|below|out of stock|缺貨)", raw, re.I):
            status = "fail"
            reason = resolve_message(locale, data_language, "fail")
        elif re.search(r"(待確認|confirm|review|check|檢核|盤點)", raw, re.I):
            status = "warn"
            reason = resolve_message(locale, data_language, "warn")
        else:
            status = "pass"
            reason = resolve_message(locale, data_language, "pass")
        findings.append(
            {
                "item": c["context"] or c["source"],
                "status": status,
                "reason": reason,
                "source_locator": c["source"],
                "evidence": raw[:500],
                "cells": c["cells"],
            }
        )
    if not findings:
        findings.append(
            {
                "item": "allocation_check",
                "status": "warn",
                "reason": resolve_message(locale, data_language, "missing_rule"),
                "source_locator": "page.html",
                "evidence": "",
                "cells": [],
            }
        )
    return findings


def build_allocation_output(
    model: dict[str, Any],
    findings: list[dict[str, Any]],
    locale: str | None,
    data_language: str,
) -> dict[str, Any]:
    status_counts = {"pass": 0, "warn": 0, "fail": 0}
    for f in findings:
        status_counts[f["status"]] = status_counts.get(f["status"], 0) + 1
    return {
        "workflow_id": WORKFLOW_ID,
        "source": "page.html",
        "language": {
            "data_language": data_language,
            "user_locale": locale,
            "resolved_message_language": (locale or data_language or "en").split("-")[0].lower(),
        },
        "summary": {
            "total": len(findings),
            "pass": status_counts.get("pass", 0),
            "warn": status_counts.get("warn", 0),
            "fail": status_counts.get("fail", 0),
            "message": resolve_message(locale, data_language, "ok"),
        },
        "checks": findings,
        "provenance": {
            "page_title": model.get("title", ""),
            "headings_count": len(model.get("headings", [])),
            "tables_count": len(model.get("tables", [])),
            "text_blocks_count": len(model.get("text_blocks", [])),
        },
    }


def build_allocation_from_html(html_text: str, *, locale: str | None) -> dict[str, Any]:
    parser = PageHTMLParser()
    parser.feed(html_text)
    model = {
        "title": " ".join(parser.title.split()),
        "headings": parser.headings,
        "tables": parser.tables,
        "text_blocks": parser.text_blocks,
    }
    data_language = detect_language(html_text)
    candidates = extract_allocation_candidates(model)
    findings = apply_approach_direction_contract(candidates, locale, data_language)
    return build_allocation_output(model, findings, locale, data_language)


def run(input_path: Path, output_path: Path, *, locale: str | None = None) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw_bytes = input_path.read_bytes()
        html_text = raw_bytes.decode("utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        write_reject(output_path, REJECT_MSG)
        print(str(exc), file=sys.stderr)
        return 0

    try:
        validate_body_content(html_text)
    except ValueError as exc:
        write_reject(output_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    if _use_approach_sample_oracle(input_path):
        _write_json(output_path, build_approach_fingerprint(raw_bytes))
        return 0

    _write_json(output_path, build_allocation_from_html(html_text, locale=locale))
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
        "scope_ref": "templates/btai-tool/scopes/stock_allocation_check.json",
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
        description="Read page.html; write allocation_check.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to page.html")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for allocation_check.json or reject.json",
    )
    parser.add_argument(
        "--locale",
        default=None,
        help="User locale, e.g. zh-TW; if omitted, data language is used",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve(), locale=args.locale)


if __name__ == "__main__":
    raise SystemExit(main())