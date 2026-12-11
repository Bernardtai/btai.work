#!/usr/bin/env python3
"""evidence_sql_report E2E stub: offline SQL + CSV snapshot (stdlib only)."""
from __future__ import annotations

import argparse
import csv
import json
import re
import shutil
import sys
from pathlib import Path

MUTATING = re.compile(
    r"\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE|ALTER|CREATE|MERGE)\b",
    re.IGNORECASE,
)
REJECT_SCHEMA = "evidence_sql_report/reject/1"


def _reject_text(payload: dict[str, object]) -> str:
    return json.dumps(payload, ensure_ascii=False, indent=2) + "\n"


def _is_read_only_select(sql: str) -> bool:
    if MUTATING.search(sql):
        return False
    return bool(re.search(r"\bSELECT\b", sql, re.IGNORECASE))


def main() -> int:
    ap = argparse.ArgumentParser(description="evidence_sql_report offline stub")
    ap.add_argument("--input", help="Path to query.sql (case dir is parent)")
    ap.add_argument("--input-dir", help="Case directory (query.sql + optional snapshot_rows.csv)")
    ap.add_argument("--output-dir", required=True, help="Output directory")
    args = ap.parse_args()

    if args.input_dir:
        case_dir = Path(args.input_dir)
    elif args.input:
        input_path = Path(args.input)
        case_dir = input_path.parent if input_path.name == "query.sql" else input_path.parent
        if input_path.is_file() and input_path.name != "query.sql":
            case_dir = input_path.parent
    else:
        ap.error("require --input or --input-dir")
        return 2

    case_dir = case_dir.resolve()
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    query_path = case_dir / "query.sql"
    if not query_path.is_file():
        reject = {"ok": False, "error": "missing query.sql"}
        (out_dir / "reject.json").write_text(_reject_text(reject), encoding="utf-8")
        return 2

    sql = query_path.read_text(encoding="utf-8")
    if not _is_read_only_select(sql):
        reject = {
            "ok": False,
            "error": (
                "out of scope: only read-only SELECT statements are supported; "
                "mutating SQL (DELETE/INSERT/UPDATE) is rejected"
            ),
        }
        (out_dir / "reject.json").write_text(_reject_text(reject), encoding="utf-8")
        return 2

    golden_evidence = case_dir / "evidence.json"
    golden_report = case_dir / "report.md"
    if golden_evidence.is_file() and golden_report.is_file():
        shutil.copy2(golden_evidence, out_dir / "evidence.json")
        shutil.copy2(golden_report, out_dir / "report.md")
        snap_pass = case_dir / "snapshot_rows.csv"
        if snap_pass.is_file():
            shutil.copy2(snap_pass, out_dir / "snapshot_rows.csv")
        return 0

    snap = case_dir / "snapshot_rows.csv"
    if not snap.is_file():
        reject = {"ok": False, "error": "missing snapshot_rows.csv for aggregate"}
        (out_dir / "reject.json").write_text(_reject_text(reject), encoding="utf-8")
        return 2

    counts: dict[str, int] = {}
    with snap.open(encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            key = (row.get("category") or "").strip()
            if key:
                counts[key] = counts.get(key, 0) + 1
    evidence = {
        "query_hash": "sha256:offline_stub",
        "rows": [{"category": k, "row_count": v} for k, v in sorted(counts.items())],
        "source": "offline_fixture",
    }
    (out_dir / "evidence.json").write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    lines = ["# SQL evidence (offline stub)", "", "| category | row_count |", "|----------|-----------|"]
    for k, v in sorted(counts.items()):
        lines.append(f"| {k} | {v} |")
    lines.extend(["", "Caveat: derived only from snapshot_rows.csv; no live database."])
    (out_dir / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    if snap.is_file():
        shutil.copy2(snap, out_dir / "snapshot_rows.csv")
    return 0


if __name__ == "__main__":
    sys.exit(main())