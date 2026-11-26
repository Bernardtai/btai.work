#!/usr/bin/env python3
"""Extract posted OFX STMTTRN rows to transactions.csv (house building gate)."""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

WORKFLOW_ID = "ofx_transactions"
EVAL_FORMAT = "btai-house-building-eval/1"
FIELDNAMES = ("posted", "amount", "name")

_STMTTRN_SPLIT = re.compile(r"<STMTTRN>", re.IGNORECASE)
_TAG_RE = re.compile(r"<([A-Z0-9]+)>([^<\r\n]*)", re.IGNORECASE)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _read_ofx_text(path: Path) -> str:
    raw = path.read_bytes()
    if not raw.strip():
        raise ValueError("Input file is empty or not usable")
    return raw.decode("utf-8", errors="replace")


def _tags_in_block(block: str) -> dict[str, str]:
    tags: dict[str, str] = {}
    for match in _TAG_RE.finditer(block):
        key = match.group(1).upper()
        val = match.group(2).strip()
        tags[key] = val
    return tags


def _normalize_posted(raw: str) -> str:
    text = raw.strip()
    if not text:
        return ""
    digits = re.sub(r"[^0-9]", "", text)
    return digits[:8] if len(digits) >= 8 else digits


def _normalize_amount(raw: str) -> str:
    text = raw.strip()
    if not text:
        return ""
    try:
        value = Decimal(text)
    except InvalidOperation:
        return text
    text_formatted = format(value, "f")
    if "." in text_formatted:
        text_formatted = text_formatted.rstrip("0").rstrip(".")
    if "." not in text_formatted:
        text_formatted = text_formatted + ".00"
    elif len(text_formatted.split(".", 1)[1]) == 1:
        text_formatted = text_formatted + "0"
    return text_formatted


def extract_posted_rows(ofx_text: str) -> list[dict[str, str]]:
    parts = _STMTTRN_SPLIT.split(ofx_text)
    rows: list[dict[str, str]] = []
    for part in parts[1:]:
        stop = re.search(r"</STMTTRN>", part, re.IGNORECASE)
        block = part[: stop.start()] if stop else part
        tags = _tags_in_block(block)
        posted = _normalize_posted(tags.get("DTPOSTED", ""))
        amount = _normalize_amount(tags.get("TRNAMT", ""))
        name = tags.get("NAME", "")
        if not (posted or amount or name):
            continue
        rows.append({"posted": posted, "amount": amount, "name": name})
    if not rows and "<STMTTRN" not in ofx_text.upper():
        raise ValueError("Input file is empty or not usable")
    return rows


def write_csv(rows: list[dict[str, str]], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDNAMES, lineterminator="\n")
        writer.writeheader()
        for row in rows:
            writer.writerow(row)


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
    ofx_text = _read_ofx_text(input_path)
    rows = extract_posted_rows(ofx_text)
    if output_path.name.endswith(".csv"):
        write_csv(rows, output_path)
    else:
        raise ValueError(f"unexpected output name: {output_path.name}")
    print(output_path)
    return 0


def _ensure_btai_core_importable(repo_root: Path) -> None:
    src = repo_root / "packages" / "btai-core" / "src"
    entry = str(src.resolve())
    if src.is_dir() and entry not in sys.path:
        sys.path.insert(0, entry)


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
        "meta": {"source": "ofx_transactions.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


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
        "scope_ref": "templates/btai-tool/scopes/ofx_transactions.json",
        "output_kind": "csv",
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
    parser = argparse.ArgumentParser(description="Extract posted OFX transactions to CSV.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to stmt.ofx")
    parser.add_argument("--output", type=Path, default=None, help="Path to transactions.csv or reject.json")
    parser.add_argument("stmt_ofx_path", type=Path, nargs="?", default=None, help="Legacy positional stmt.ofx")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    input_path = args.input or args.stmt_ofx_path
    output_path = args.output
    if not input_path or not output_path:
        parser.error("--input and --output are required unless --sample-build")

    try:
        return run(input_path.resolve(), output_path.resolve())
    except (OSError, ValueError) as exc:
        msg = str(exc)
        if output_path.resolve().name == "reject.json":
            write_reject(output_path.resolve(), msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())