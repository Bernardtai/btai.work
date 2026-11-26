#!/usr/bin/env python3
"""Validate IBAN or ISBN-13 identifiers; write checksum_report.json or reject.json."""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

WORKFLOW_ID = "id_checksum"
SCHEMA = "id_checksum/1"
EVAL_FORMAT = "btai-house-building-eval/1"
EMPTY_OBJECT_ERROR = "JSON input must be a non-empty object"


def normalize_iban(value: str) -> str:
    return "".join(ch for ch in value if not ch.isspace()).upper()


def normalize_isbn13(value: str) -> str:
    return re.sub(r"[^0-9]", "", value)


def iban_mod97(normalized: str) -> int:
    rearranged = normalized[4:] + normalized[:4]
    digits: list[str] = []
    for ch in rearranged:
        if ch.isdigit():
            digits.append(ch)
        elif "A" <= ch <= "Z":
            digits.append(str(ord(ch) - ord("A") + 10))
        else:
            raise ValueError("invalid_iban_character")
    return int("".join(digits)) % 97


def validate_iban(value: str) -> tuple[str, bool]:
    normalized = normalize_iban(value)
    if not re.fullmatch(r"[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}", normalized):
        return normalized, False
    try:
        rem = iban_mod97(normalized)
    except ValueError:
        return normalized, False
    return normalized, rem == 1


def isbn13_check_digit(first12: str) -> int:
    total = 0
    for i, ch in enumerate(first12):
        total += int(ch) * (1 if i % 2 == 0 else 3)
    return (10 - (total % 10)) % 10


def validate_isbn13(value: str) -> tuple[str, bool]:
    normalized = normalize_isbn13(value)
    if not re.fullmatch(r"[0-9]{13}", normalized):
        return normalized, False
    expected = isbn13_check_digit(normalized[:12])
    actual = int(normalized[-1])
    return normalized, expected == actual


def load_items(data: Any) -> list[dict[str, str]]:
    if isinstance(data, dict) and not data:
        raise ValueError(EMPTY_OBJECT_ERROR)
    if isinstance(data, list):
        raw_items = data
    elif isinstance(data, dict):
        items_field = data.get("items")
        if isinstance(items_field, list):
            raw_items = items_field
        else:
            raw_items = [data]
    else:
        raise ValueError("check.json must be a JSON object or array")
    if not raw_items:
        raise ValueError("check.json must contain at least one item")
    items: list[dict[str, str]] = []
    for idx, item in enumerate(raw_items):
        if not isinstance(item, dict):
            raise ValueError(f"item {idx} must be an object")
        kind = str(item.get("kind", "")).lower().strip()
        value = item.get("value")
        if kind not in {"iban", "isbn"}:
            raise ValueError(f"item {idx}: kind must be iban or isbn")
        if not isinstance(value, str):
            raise ValueError(f"item {idx}: value must be string")
        items.append({"kind": kind, "value": value})
    return items


def build_report(items: list[dict[str, str]]) -> dict[str, Any]:
    results: list[dict[str, Any]] = []
    for item in items:
        if item["kind"] == "iban":
            normalized, ok = validate_iban(item["value"])
        else:
            normalized, ok = validate_isbn13(item["value"])
        results.append({"kind": item["kind"], "normalized": normalized, "ok": ok})
    return {"schema": SCHEMA, "results": results}


def write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        write_json(reject_path, {"error": message, "ok": False})


def write_markdown_summary(output_dir: Path, results: list[dict[str, Any]]) -> None:
    valid = sum(1 for r in results if r["ok"])
    invalid = len(results) - valid
    lines = [
        "# checksum_report",
        "",
        f"- total: {len(results)}",
        f"- valid: {valid}",
        f"- invalid: {invalid}",
        "",
        "| kind | normalized | ok |",
        "|---|---|---|",
    ]
    for r in results:
        lines.append(f"| {r['kind']} | {r['normalized']} | {r['ok']} |")
    (output_dir / "checksum_report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def run(input_path: Path, output_dir: Path) -> int:
    try:
        with input_path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        items = load_items(data)
        report = build_report(items)
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        if isinstance(exc, json.JSONDecodeError):
            msg = "invalid JSON input"
        else:
            msg = str(exc)
        write_reject(output_dir, msg)
        print(f"rejected: {msg}", file=sys.stderr)
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)
    write_json(output_dir / "checksum_report.json", report)
    write_markdown_summary(output_dir, report["results"])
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
        "evaluated_at": report.get("finished_at", ""),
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
        "scope_ref": "templates/btai-tool/scopes/id_checksum.json",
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
    parser = argparse.ArgumentParser(description="Validate IBAN/ISBN-13; write checksum_report.json.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", default="check.json")
    parser.add_argument("--outdir", default=".")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    return run(Path(args.input).resolve(), Path(args.outdir).resolve())


if __name__ == "__main__":
    raise SystemExit(main())