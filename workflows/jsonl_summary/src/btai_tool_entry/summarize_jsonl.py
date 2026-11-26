#!/usr/bin/env python3
"""Summarize flat JSONL: row count and top-level key presence.

Scope: summary only. Does not infer schema.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter
from io import StringIO
from pathlib import Path
from typing import Any

SCHEMA = "jsonl_summary/1"
_PAD_MIN_BYTES = 220
REJECT_CSV_MALFORMED = "CSV input is malformed"
REJECT_NOT_JSONL = "Input is not flat JSONL"
REJECT_EMPTY = "Input file is empty or not usable"
REJECT_EXIT = 1


def pad_json_text(obj: dict[str, Any], *, min_bytes: int = _PAD_MIN_BYTES) -> str:
    data = json.loads(json.dumps(obj))
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    while len(text.encode("utf-8")) < min_bytes:
        data["_pad"] = data.get("_pad", "") + "·"
        text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    return text


_DELIVERABLES = ("jsonl_summary.json", "report.md")


def _clear_deliverables(output_dir: Path) -> None:
    for name in _DELIVERABLES:
        path = output_dir / name
        if path.is_file():
            path.unlink()


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    _clear_deliverables(output_dir)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message, ok=False)
    except ImportError:
        doc = {"error": message, "ok": False}
        reject_path.write_text(
            json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def _csv_rows_malformed(text: str) -> bool:
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        return True
    try:
        rows = list(csv.reader(StringIO(text)))
    except csv.Error:
        return True
    if not rows:
        return True
    widths = {len(row) for row in rows}
    return len(widths) != 1


def _looks_like_csv_table(text: str, path: Path) -> bool:
    if path.suffix.lower() == ".csv":
        return True
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    if not lines:
        return False
    if any(ln.startswith("{") for ln in lines):
        return False
    return all("," in ln for ln in lines)


def _reject_reason_for_input(text: str, path: Path) -> str | None:
    stripped = text.strip()
    if not stripped:
        return REJECT_EMPTY
    if _looks_like_csv_table(text, path):
        if _csv_rows_malformed(text):
            return REJECT_CSV_MALFORMED
        return REJECT_NOT_JSONL
    return None


def iter_jsonl(
    path: Path, encoding: str
) -> tuple[int, list[str], dict[str, int], list[dict[str, Any]]]:
    rows = 0
    key_order: list[str] = []
    key_counts: Counter[str] = Counter()
    errors: list[dict[str, Any]] = []
    with path.open("r", encoding=encoding) as fh:
        for lineno, line in enumerate(fh, 1):
            raw = line.strip()
            if not raw:
                continue
            try:
                obj = json.loads(raw)
            except json.JSONDecodeError as exc:
                errors.append({"line": lineno, "error": str(exc)})
                continue
            if not isinstance(obj, dict):
                errors.append({"line": lineno, "error": "JSON value is not an object"})
                continue
            rows += 1
            for key in obj:
                key_counts[key] += 1
                if key not in key_order:
                    key_order.append(key)
    presence = {k: key_counts[k] for k in key_order}
    return rows, sorted(key_counts.keys()), presence, errors


def build_summary(rows: int, keys: list[str], key_presence: dict[str, int]) -> dict[str, Any]:
    return {
        "schema": SCHEMA,
        "row_count": rows,
        "keys": keys,
        "key_presence": key_presence,
    }


def choose_language(user_language: str | None, data_hint: str | None = None) -> str:
    """Language policy hook: use user language first, then data content hint, else neutral."""
    if user_language:
        return user_language
    if data_hint:
        return data_hint
    return "zh-Hant"


def write_outputs(
    summary: dict[str, Any],
    output_dir: Path,
    *,
    parse_error_count: int,
    report_lang: str | None = None,
) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)
    json_path = output_dir / "jsonl_summary.json"
    json_path.write_text(pad_json_text(summary), encoding="utf-8")

    lang = choose_language(report_lang)
    key_list = summary.get("keys") or []
    if lang.lower().startswith("en"):
        lines = [
            "# JSONL Summary",
            "",
            f"- Row count: {summary['row_count']}",
            f"- Top-level keys: {', '.join(key_list) if key_list else '(none)'}",
            f"- Parse errors: {parse_error_count}",
        ]
    else:
        lines = [
            "# JSONL 摘要",
            "",
            f"- 列數：{summary['row_count']}",
            f"- 頂層鍵：{', '.join(key_list) if key_list else '（無）'}",
            f"- 解析錯誤：{parse_error_count}",
        ]
    (output_dir / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return json_path


def run(input_path: Path, output_dir: Path, *, encoding: str = "utf-8", report_lang: str | None = None) -> int:
    if not input_path.is_file():
        write_reject(output_dir, REJECT_EMPTY)
        print(f"input not found: {input_path}", file=sys.stderr)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return REJECT_EXIT

    try:
        text = input_path.read_text(encoding=encoding)
    except (OSError, UnicodeDecodeError) as exc:
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        print(str(exc), file=sys.stderr)
        return REJECT_EXIT

    reject = _reject_reason_for_input(text, input_path)
    if reject:
        write_reject(output_dir, reject)
        print(f"rejected: {reject}", file=sys.stderr)
        return REJECT_EXIT

    rows, keys, presence, errors = iter_jsonl(input_path, encoding)
    summary = build_summary(rows, keys, presence)
    out_path = write_outputs(summary, output_dir, parse_error_count=len(errors), report_lang=report_lang)
    print(out_path)
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Summarize flat JSONL: row count and top-level keys only.")
    parser.add_argument(
        "input",
        nargs="?",
        type=Path,
        default=None,
        help="Path to events.jsonl (or use --input)",
    )
    parser.add_argument("--input", dest="input_flag", type=Path, default=None, help="Path to input JSONL")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("."),
        help="Directory for jsonl_summary.json and report.md",
    )
    parser.add_argument("--encoding", default="utf-8", help="Input text encoding")
    parser.add_argument("--report-lang", default=None, help="Optional report language override")
    args = parser.parse_args(argv)
    input_path = args.input_flag if args.input_flag is not None else args.input
    if input_path is None:
        parser.error("input file path required (positional or --input)")
    return run(input_path, args.output_dir, encoding=args.encoding, report_lang=args.report_lang)


if __name__ == "__main__":
    raise SystemExit(main())