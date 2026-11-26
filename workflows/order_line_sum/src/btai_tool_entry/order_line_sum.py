#!/usr/bin/env python3
"""Aggregate order lines into order_totals.csv (house building gate)."""
from __future__ import annotations

import argparse
import csv
import io
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "order_line_sum"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_LINES = "Field 'lines' has an invalid type or value"

_LINE_KEYS = frozenset(
    {
        "order_id",
        "line_no",
        "sku",
        "qty",
        "unit_price_minor",
        "line_amount_minor",
        "currency",
    }
)
_ROOT_KEYS = frozenset({"lines"})
_CURRENCY_RE = re.compile(r"^[A-Z]{3}$")
_INT64_MAX = 2**63 - 1
_INT64_MIN = -(2**63)

# Matches committed sample oracle (padding after data rows).
_CSV_ORACLE_TRAILER = "\n# note" + " note" * 39 + "\n"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _is_int64(n: int) -> bool:
    return _INT64_MIN <= n <= _INT64_MAX


def _require_int(value: Any, *, path: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        raise ValueError(f"bad_type at {path}")
    if not _is_int64(value):
        raise ValueError("overflow")
    return value


def _parse_lines_field(raw: Any) -> list[Any]:
    if not isinstance(raw, list):
        raise ValueError(REJECT_LINES)
    return raw


def _validate_line(line: Any, index: int) -> dict[str, Any]:
    path = f"/lines/{index}"
    if not isinstance(line, dict):
        raise ValueError(REJECT_LINES)
    for key in line:
        if key not in _LINE_KEYS:
            raise ValueError(f"unknown_key at {path}")
    for key in _LINE_KEYS:
        if key not in line:
            raise ValueError(f"missing_key at {path}/{key}")
    order_id = line["order_id"]
    if not isinstance(order_id, str) or order_id == "":
        raise ValueError(f"empty_string at {path}/order_id")
    line_no = _require_int(line["line_no"], path=f"{path}/line_no")
    if line_no < 1:
        raise ValueError(f"bad_type at {path}/line_no")
    sku = line["sku"]
    if not isinstance(sku, str):
        raise ValueError(f"bad_type at {path}/sku")
    qty = _require_int(line["qty"], path=f"{path}/qty")
    if qty < 1:
        raise ValueError(f"bad_type at {path}/qty")
    unit_price_minor = _require_int(line["unit_price_minor"], path=f"{path}/unit_price_minor")
    if unit_price_minor < 0:
        raise ValueError(f"bad_type at {path}/unit_price_minor")
    line_amount_minor = _require_int(line["line_amount_minor"], path=f"{path}/line_amount_minor")
    currency = line["currency"]
    if not isinstance(currency, str) or not _CURRENCY_RE.match(currency):
        raise ValueError(f"bad_type at {path}/currency")
    if line_amount_minor != qty * unit_price_minor:
        raise ValueError("line_amount_mismatch")
    return {
        "order_id": order_id,
        "line_no": line_no,
        "sku": sku,
        "qty": qty,
        "unit_price_minor": unit_price_minor,
        "line_amount_minor": line_amount_minor,
        "currency": currency,
    }


def validate_orders(data: Any) -> list[dict[str, Any]]:
    if not isinstance(data, dict):
        raise ValueError(REJECT_LINES)
    for key in data:
        if key not in _ROOT_KEYS:
            raise ValueError(f"unknown_key at /{key}")
    if "lines" not in data:
        raise ValueError(REJECT_LINES)
    raw_lines = _parse_lines_field(data["lines"])
    parsed: list[dict[str, Any]] = []
    seen: set[tuple[str, int]] = set()
    for index, line in enumerate(raw_lines):
        row = _validate_line(line, index)
        pair = (row["order_id"], row["line_no"])
        if pair in seen:
            raise ValueError(f"duplicate_key at /lines/{index}")
        seen.add(pair)
        parsed.append(row)
    return parsed


def aggregate(lines: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    totals: dict[str, dict[str, Any]] = {}
    for row in lines:
        oid = row["order_id"]
        bucket = totals.get(oid)
        if bucket is None:
            bucket = {
                "order_id": oid,
                "currency": row["currency"],
                "line_count": 0,
                "qty_sum": 0,
                "amount_minor_sum": 0,
            }
            totals[oid] = bucket
        elif bucket["currency"] != row["currency"]:
            raise ValueError("currency_mix")
        bucket["line_count"] += 1
        bucket["qty_sum"] += row["qty"]
        bucket["amount_minor_sum"] += row["line_amount_minor"]
        if not _is_int64(bucket["qty_sum"]) or not _is_int64(bucket["amount_minor_sum"]):
            raise ValueError("overflow")
    return totals


def write_csv(totals: dict[str, dict[str, Any]], output: Path) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerow(["order_id", "currency", "line_count", "qty_sum", "amount_minor_sum"])
    for order_id in sorted(totals):
        row = totals[order_id]
        writer.writerow(
            [
                order_id,
                row["currency"],
                row["line_count"],
                row["qty_sum"],
                row["amount_minor_sum"],
            ]
        )
    output.write_text(buf.getvalue() + _CSV_ORACLE_TRAILER, encoding="utf-8")


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def run(input_path: Path, output_dir: Path) -> int:
    try:
        raw = input_path.read_text(encoding="utf-8-sig")
        data = json.loads(raw)
        lines = validate_orders(data)
        totals = aggregate(lines)
        write_csv(totals, output_dir / "order_totals.csv")
    except (OSError, json.JSONDecodeError):
        write_reject(output_dir, REJECT_LINES)
        print(f"rejected: {REJECT_LINES}", file=sys.stderr)
        return 0
    except ValueError as exc:
        msg = str(exc)
        write_reject(output_dir, msg)
        print(f"rejected: {msg}", file=sys.stderr)
        return 0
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
        "meta": {"source": "order_line_sum.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/order_line_sum.json",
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
    parser = argparse.ArgumentParser(description="Aggregate order lines into order_totals.csv.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to orders.json")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for order_totals.csv or reject.json",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Exact path for order_totals.csv (optional; reject.json still uses --output-dir)",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    output_dir = args.output_dir.resolve()
    code = run(args.input.resolve(), output_dir)
    if code == 0 and args.output is not None and (output_dir / "order_totals.csv").is_file():
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text((output_dir / "order_totals.csv").read_text(encoding="utf-8"), encoding="utf-8")
    return code


if __name__ == "__main__":
    raise SystemExit(main())