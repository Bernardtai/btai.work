#!/usr/bin/env python3
"""Compare order line unit prices against quantity tier price table (house building gate)."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "price_tier_check"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_ID = "price_tier_check/1"
REJECT_TIERS = "Field 'tiers' has an invalid type or value"
REJECT_LINES = "Field 'lines' has an invalid type or value"

_TIER_KEYS = frozenset({"sku", "currency", "min_qty", "unit_price_minor"})
_LINE_KEYS = frozenset({"line_id", "sku", "currency", "qty", "unit_price_minor"})
_ROOT_KEYS = frozenset({"tiers", "lines"})


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _require_int(value: Any, *, path: str, minimum: int | None = None) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        raise ValueError(f"bad_type at {path}")
    if minimum is not None and value < minimum:
        raise ValueError(f"bad_type at {path}")
    return value


def _parse_tiers(raw: Any) -> list[Any]:
    if not isinstance(raw, list):
        raise ValueError(REJECT_TIERS)
    return raw


def _parse_lines(raw: Any) -> list[Any]:
    if not isinstance(raw, list):
        raise ValueError(REJECT_LINES)
    return raw


def _validate_tier(entry: Any, index: int) -> dict[str, Any]:
    path = f"/tiers/{index}"
    if not isinstance(entry, dict):
        raise ValueError(REJECT_TIERS)
    for key in entry:
        if key not in _TIER_KEYS:
            raise ValueError(f"unknown_key at {path}")
    for key in _TIER_KEYS:
        if key not in entry:
            raise ValueError(f"missing_key at {path}/{key}")
    sku = entry["sku"]
    if not isinstance(sku, str) or sku == "":
        raise ValueError(f"bad_type at {path}/sku")
    currency = entry["currency"]
    if not isinstance(currency, str) or currency == "":
        raise ValueError(f"bad_type at {path}/currency")
    min_qty = _require_int(entry["min_qty"], path=f"{path}/min_qty", minimum=1)
    unit_price_minor = _require_int(entry["unit_price_minor"], path=f"{path}/unit_price_minor", minimum=0)
    return {
        "sku": sku,
        "currency": currency,
        "min_qty": min_qty,
        "unit_price_minor": unit_price_minor,
    }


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
    line_id = entry["line_id"]
    if not isinstance(line_id, str) or line_id == "":
        raise ValueError(f"bad_type at {path}/line_id")
    sku = entry["sku"]
    if not isinstance(sku, str):
        raise ValueError(f"bad_type at {path}/sku")
    currency = entry["currency"]
    if not isinstance(currency, str) or currency == "":
        raise ValueError(f"bad_type at {path}/currency")
    qty = _require_int(entry["qty"], path=f"{path}/qty", minimum=1)
    unit_price_minor = _require_int(entry["unit_price_minor"], path=f"{path}/unit_price_minor", minimum=0)
    return {
        "line_id": line_id,
        "sku": sku,
        "currency": currency,
        "qty": qty,
        "unit_price_minor": unit_price_minor,
    }


def load_price_input(data: Any) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if not isinstance(data, dict):
        raise ValueError(REJECT_TIERS)
    for key in data:
        if key not in _ROOT_KEYS:
            raise ValueError(f"unknown_key at /{key}")
    if "tiers" not in data:
        raise ValueError(REJECT_TIERS)
    raw_tiers = _parse_tiers(data["tiers"])
    if "lines" not in data:
        raise ValueError(REJECT_LINES)
    raw_lines = _parse_lines(data["lines"])
    tiers: list[dict[str, Any]] = []
    seen_tier: set[tuple[str, str, int]] = set()
    for index, entry in enumerate(raw_tiers):
        row = _validate_tier(entry, index)
        key = (row["sku"], row["currency"], row["min_qty"])
        if key in seen_tier:
            raise ValueError(f"duplicate_key at /tiers/{index}")
        seen_tier.add(key)
        tiers.append(row)
    lines: list[dict[str, Any]] = []
    seen_line: set[str] = set()
    for index, entry in enumerate(raw_lines):
        row = _validate_line(entry, index)
        if row["line_id"] in seen_line:
            raise ValueError(f"duplicate_key at /lines/{index}")
        seen_line.add(row["line_id"])
        lines.append(row)
    return tiers, lines


def _tier_index(tiers: list[dict[str, Any]]) -> dict[tuple[str, str], list[dict[str, Any]]]:
    index: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for tier in tiers:
        key = (tier["sku"], tier["currency"])
        index.setdefault(key, []).append(tier)
    for key in index:
        index[key].sort(key=lambda t: t["min_qty"])
    return index


def _pick_tier(candidates: list[dict[str, Any]], qty: int) -> dict[str, Any] | None:
    eligible = [t for t in candidates if t["min_qty"] <= qty]
    if not eligible:
        return None
    return max(eligible, key=lambda t: t["min_qty"])


def build_price_check(tiers: list[dict[str, Any]], lines: list[dict[str, Any]]) -> dict[str, Any]:
    index = _tier_index(tiers)
    rows: list[dict[str, Any]] = []
    mismatch_count = 0
    unmatched_count = 0
    for line in sorted(lines, key=lambda r: r["line_id"]):
        actual = line["unit_price_minor"]
        base = {
            "line_id": line["line_id"],
            "sku": line["sku"],
            "currency": line["currency"],
            "qty": line["qty"],
            "actual_unit_price_minor": actual,
        }
        tier = _pick_tier(index.get((line["sku"], line["currency"]), []), line["qty"])
        if tier is None:
            unmatched_count += 1
            rows.append({**base, "matched": False})
            continue
        expected = tier["unit_price_minor"]
        delta = actual - expected
        matched = True
        row = {
            **base,
            "matched": matched,
            "min_qty": tier["min_qty"],
            "expected_unit_price_minor": expected,
            "delta_minor": delta,
        }
        rows.append(row)
        if delta != 0:
            mismatch_count += 1
    return {
        "schema": SCHEMA_ID,
        "mismatch_count": mismatch_count,
        "unmatched_count": unmatched_count,
        "rows": rows,
    }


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


def run(input_path: Path, output_dir: Path) -> int:
    try:
        raw = input_path.read_text(encoding="utf-8-sig")
        data = json.loads(raw)
        tiers, lines = load_price_input(data)
        result = build_price_check(tiers, lines)
        write_json(output_dir / "price_check.json", result)
    except (OSError, json.JSONDecodeError):
        write_reject(output_dir, REJECT_TIERS)
        print(f"rejected: {REJECT_TIERS}", file=sys.stderr)
        return 0
    except ValueError as exc:
        msg = str(exc)
        if msg in (REJECT_TIERS, REJECT_LINES):
            write_reject(output_dir, msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(f"price_tier_check error: {msg}", file=sys.stderr)
        return 2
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
        "meta": {"source": "price_tier_check.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/price_tier_check.json",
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
    parser = argparse.ArgumentParser(description="Compare line unit prices with quantity tier prices.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to price_input.json")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for price_check.json or reject.json",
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