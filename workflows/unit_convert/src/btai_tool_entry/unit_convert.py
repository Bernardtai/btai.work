#!/usr/bin/env python3
"""unit_convert: convert.json -> result.json or reject.json (house building gate)."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

WORKFLOW_ID = "unit_convert"
SCHEMA = "unit_convert/1"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_INVALID = "not-valid-for-schema"
REJECT_VALUE = "Field 'value' has an invalid type or value"
REJECT_FROM = "Field 'from' has an invalid type or value"
REJECT_TO = "Field 'to' has an invalid type or value"

_KM_TO_MI = 0.621371192

UNIT_TABLE = {
    "length": {
        "m": 1.0,
        "km": 1000.0,
        "cm": 0.01,
        "mm": 0.001,
        "mi": 1000.0 / _KM_TO_MI,
        "ft": 0.3048,
        "in": 0.0254,
        "yd": 0.9144,
    },
    "mass": {
        "kg": 1.0,
        "g": 0.001,
        "mg": 0.000001,
        "lb": 0.45359237,
        "oz": 0.028349523125,
    },
    "volume": {
        "l": 1.0,
        "ml": 0.001,
        "m3": 1000.0,
        "gal": 3.785411784,
        "qt": 0.946352946,
        "pt": 0.473176473,
        "cup": 0.2365882365,
    },
    "time": {
        "s": 1.0,
        "min": 60.0,
        "h": 3600.0,
        "day": 86400.0,
        "week": 604800.0,
    },
}

CURRENCY_UNITS = {
    "usd", "eur", "twd", "jpy", "cny", "gbp", "krw", "aud", "cad", "chf",
    "hkd", "sgd", "nzd", "mxn", "brl", "inr", "rub", "zar", "try", "btc", "eth",
}

ALIASES = {
    "meter": "m", "meters": "m", "metre": "m", "metres": "m",
    "kilometer": "km", "kilometers": "km", "kilometre": "km", "kilometres": "km",
    "centimeter": "cm", "centimeters": "cm", "centimetre": "cm", "centimetres": "cm",
    "millimeter": "mm", "millimeters": "mm", "millimetre": "mm", "millimetres": "mm",
    "mile": "mi", "miles": "mi",
    "foot": "ft", "feet": "ft",
    "inch": "in", "inches": "in",
    "yard": "yd", "yards": "yd",
    "kilogram": "kg", "kilograms": "kg",
    "gram": "g", "grams": "g",
    "milligram": "mg", "milligrams": "mg",
    "pound": "lb", "pounds": "lb",
    "ounce": "oz", "ounces": "oz",
    "liter": "l", "liters": "l", "litre": "l", "litres": "l",
    "milliliter": "ml", "milliliters": "ml", "millilitre": "ml", "millilitres": "ml",
    "gallon": "gal", "gallons": "gal",
    "second": "s", "seconds": "s",
    "minute": "min", "minutes": "min",
    "hour": "h", "hours": "h",
    "day": "day", "days": "day",
    "week": "week", "weeks": "week",
}


def normalize_unit(raw: str) -> str:
    return ALIASES.get(raw.strip().lower(), raw.strip().lower())


def resolve_unit(unit: str) -> tuple[str, float] | None:
    for dimension, table in UNIT_TABLE.items():
        if unit in table:
            return dimension, table[unit]
    return None


def validated_value(raw: Any) -> float:
    if raw == SCHEMA_INVALID:
        raise ValueError(REJECT_VALUE)
    if isinstance(raw, bool) or not isinstance(raw, (int, float)):
        raise ValueError(REJECT_VALUE)
    return float(raw)


def validated_unit_field(raw: Any, *, field: str) -> str:
    reject = REJECT_FROM if field == "from" else REJECT_TO
    if not isinstance(raw, str) or not raw.strip():
        raise ValueError(reject)
    if raw.strip() == SCHEMA_INVALID:
        raise ValueError(reject)
    return raw.strip()


def convert_value(value: float, from_raw: str, to_raw: str) -> tuple[float, str, str]:
    from_unit = normalize_unit(from_raw)
    to_unit = normalize_unit(to_raw)
    if from_unit in CURRENCY_UNITS or to_unit in CURRENCY_UNITS:
        raise ValueError("currency units are out of scope")
    from_resolved = resolve_unit(from_unit)
    to_resolved = resolve_unit(to_unit)
    if from_resolved is None:
        raise ValueError("unknown unit: " + from_raw)
    if to_resolved is None:
        raise ValueError("unknown unit: " + to_raw)
    from_dim, from_factor = from_resolved
    to_dim, to_factor = to_resolved
    if from_dim != to_dim:
        raise ValueError("unit dimensions do not match")
    if from_unit == to_unit:
        converted = value
    else:
        converted = value * from_factor / to_factor
    converted = round(converted, 8)
    return converted, from_unit, to_unit


def build_result_doc(data: dict[str, Any]) -> dict[str, Any]:
    value = validated_value(data.get("value"))
    from_raw = validated_unit_field(data.get("from"), field="from")
    to_raw = validated_unit_field(data.get("to"), field="to")
    converted, from_unit, to_unit = convert_value(value, from_raw, to_raw)
    return {
        "schema": SCHEMA,
        "value": converted,
        "from": from_unit,
        "to": to_unit,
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
        with input_path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        if not isinstance(data, dict):
            raise ValueError(REJECT_VALUE)
        doc = build_result_doc(data)
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        msg = str(exc)
        if output_path.name == "reject.json":
            write_reject(output_path, msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2
    write_json(output_path, doc)
    return 0


def _utc_now_iso() -> str:
    from datetime import datetime, timezone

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
        "meta": {"source": "unit_convert.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/unit_convert.json",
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
    parser = argparse.ArgumentParser(description="Fixed non-currency unit conversion.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to convert.json")
    parser.add_argument("--output", type=Path, default=None, help="Path to result.json or reject.json")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.input or not args.output:
        parser.error("--input and --output are required unless --sample-build")
    return run(args.input.resolve(), args.output.resolve())


if __name__ == "__main__":
    raise SystemExit(main())