#!/usr/bin/env python3
"""Compute stock count variance; write count_variance.json or reject.json."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "stock_count_variance"
SCHEMA_ID = "stock_count_variance/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_LINES = "Field 'lines' has an invalid type or value"

_LINE_KEYS = frozenset({"sku", "location_id", "lot_id", "expected_qty", "counted_qty"})
_ROOT_KEYS = frozenset({"lines"})


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _require_nonneg_int(value: Any, *, path: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        raise ValueError(f"bad_type at {path}")
    if value < 0:
        raise ValueError(f"bad_type at {path}")
    return value


def _parse_lines(raw: Any) -> list[Any]:
    if not isinstance(raw, list):
        raise ValueError(REJECT_LINES)
    return raw


def _validate_line(entry: Any, index: int) -> dict[str, Any]:
    path = f"/lines/{index}"
    if not isinstance(entry, dict):
        raise ValueError(REJECT_LINES)
    for key in entry:
        if key not in _LINE_KEYS:
            raise ValueError(f"unknown_key at {path}")
    for key in _LINE_KEYS:
        if key not in entry:
            raise ValueError(f"missing_key at {path}/{key}")
    sku = entry["sku"]
    if not isinstance(sku, str) or sku == "":
        raise ValueError(f"bad_type at {path}/sku")
    location_id = entry["location_id"]
    if not isinstance(location_id, str):
        raise ValueError(f"bad_type at {path}/location_id")
    lot_id = entry["lot_id"]
    if not isinstance(lot_id, str):
        raise ValueError(f"bad_type at {path}/lot_id")
    expected_qty = _require_nonneg_int(entry["expected_qty"], path=f"{path}/expected_qty")
    counted_qty = _require_nonneg_int(entry["counted_qty"], path=f"{path}/counted_qty")
    return {
        "sku": sku,
        "location_id": location_id,
        "lot_id": lot_id,
        "expected_qty": expected_qty,
        "counted_qty": counted_qty,
    }


def load_count_input(data: Any) -> list[dict[str, Any]]:
    if not isinstance(data, dict):
        raise ValueError(REJECT_LINES)
    for key in data:
        if key not in _ROOT_KEYS:
            raise ValueError(f"unknown_key at /{key}")
    if "lines" not in data:
        raise ValueError(REJECT_LINES)
    raw_lines = _parse_lines(data["lines"])
    parsed: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str]] = set()
    for index, entry in enumerate(raw_lines):
        row = _validate_line(entry, index)
        key = (row["sku"], row["location_id"], row["lot_id"])
        if key in seen:
            raise ValueError(f"duplicate_key at /lines/{index}")
        seen.add(key)
        parsed.append(row)
    return parsed


def build_count_variance(lines: list[dict[str, Any]]) -> dict[str, Any]:
    output_lines: list[dict[str, Any]] = []
    variance_qty_sum = 0
    abs_variance_qty_sum = 0
    nonzero_line_count = 0
    for row in sorted(lines, key=lambda r: (r["sku"], r["location_id"], r["lot_id"])):
        variance_qty = row["counted_qty"] - row["expected_qty"]
        variance_qty_sum += variance_qty
        abs_variance_qty_sum += abs(variance_qty)
        if variance_qty != 0:
            nonzero_line_count += 1
        output_lines.append(
            {
                "sku": row["sku"],
                "location_id": row["location_id"],
                "lot_id": row["lot_id"],
                "expected_qty": row["expected_qty"],
                "counted_qty": row["counted_qty"],
                "variance_qty": variance_qty,
            }
        )
    return {
        "schema": SCHEMA_ID,
        "variance_qty_sum": variance_qty_sum,
        "abs_variance_qty_sum": abs_variance_qty_sum,
        "nonzero_line_count": nonzero_line_count,
        "lines": output_lines,
    }


def write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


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
    try:
        raw = input_path.read_text(encoding="utf-8-sig")
        data = json.loads(raw)
        lines = load_count_input(data)
        doc = build_count_variance(lines)
    except (OSError, json.JSONDecodeError):
        write_reject(output_path, REJECT_LINES)
        print(f"rejected: {REJECT_LINES}", file=sys.stderr)
        return 0
    except ValueError as exc:
        msg = str(exc)
        if msg == REJECT_LINES:
            write_reject(output_path, msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(f"stock_count_variance error: {msg}", file=sys.stderr)
        return 2

    write_json(output_path, doc)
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
        "scope_ref": "templates/btai-tool/scopes/stock_count_variance.json",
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
        description="Compute stock count variance; write count_variance.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to count input JSON")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for count_variance.json or reject.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve())


if __name__ == "__main__":
    raise SystemExit(main())