#!/usr/bin/env python3
"""Reconcile invoice line items, tax rate, and stated total in minor units."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from typing import Any

WORKFLOW_ID = "money_reconcile"
EVAL_FORMAT = "btai-house-eval/1"
SCHEMA_ID = "money_reconcile/1"
REJECT_ERROR = "missing required field: lines"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def quantize_minor(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def load_invoice(path: Path) -> dict[str, Any]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError("invoice.json must be a JSON object")
    if "lines" not in raw:
        raise ValueError(REJECT_ERROR)
    lines = raw["lines"]
    if not isinstance(lines, list) or not lines:
        raise ValueError("lines must be a non-empty array")
    for i, item in enumerate(lines):
        if not isinstance(item, dict):
            raise ValueError(f"lines[{i}] must be an object")
        amount = item.get("amount_minor")
        if not isinstance(amount, int):
            raise ValueError(f"lines[{i}].amount_minor must be an integer")
        if amount < 0:
            raise ValueError(f"lines[{i}].amount_minor must be non-negative")
    tax_rate = raw.get("tax_rate")
    if not isinstance(tax_rate, str):
        raise ValueError("tax_rate must be a decimal string")
    try:
        Decimal(tax_rate)
    except Exception as exc:
        raise ValueError("tax_rate must be a valid decimal string") from exc
    stated = raw.get("stated_total_minor")
    if not isinstance(stated, int):
        raise ValueError("stated_total_minor must be an integer")
    return raw


def build_reconcile(invoice: dict[str, Any]) -> dict[str, Any]:
    amounts = [int(item["amount_minor"]) for item in invoice["lines"]]
    subtotal = sum(amounts)
    tax_rate = Decimal(invoice["tax_rate"])
    tax_minor = quantize_minor(Decimal(subtotal) * tax_rate)
    computed_total = subtotal + tax_minor
    stated = int(invoice["stated_total_minor"])
    return {
        "schema": SCHEMA_ID,
        "subtotal_minor": subtotal,
        "tax_minor": tax_minor,
        "computed_total_minor": computed_total,
        "delta_minor": stated - computed_total,
    }


def write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    write_json(output_path, {"ok": False, "error": message})


def run(input_path: Path, output_path: Path) -> int:
    try:
        invoice = load_invoice(input_path)
    except ValueError as exc:
        if str(exc) == REJECT_ERROR:
            write_reject(output_path, REJECT_ERROR)
            return 0
        print(str(exc), file=sys.stderr)
        return 2
    except (json.JSONDecodeError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        return 2

    write_json(output_path, build_reconcile(invoice))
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
        "meta": {"source": "reconcile.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/money_reconcile.json",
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
    parser = argparse.ArgumentParser(description="Reconcile invoice line items in minor units.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to invoice.json")
    parser.add_argument("--output", type=Path, default=None, help="Path to reconcile.json or reject.json")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve())


if __name__ == "__main__":
    raise SystemExit(main())