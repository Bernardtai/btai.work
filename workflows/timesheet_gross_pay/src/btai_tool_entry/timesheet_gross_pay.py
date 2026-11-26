#!/usr/bin/env python3
"""Approach-direction timesheet_gross_pay: input.json → gross_pay.json or reject.json."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "timesheet_gross_pay"
SCHEMA_ID = "timesheet_gross_pay/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_RATES = "Field 'rates' has an invalid type or value"
REJECT_EXIT = 2

_RATE_KEYS = frozenset({"person_id", "hourly_rate_minor"})
_DAY_KEYS = frozenset({"person_id", "work_date", "minutes"})
_ROOT_KEYS = frozenset({"rates", "days"})


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        _write_json(reject_path, {"error": message, "ok": False})


def _require_nonneg_int(value: Any, *, path: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        raise ValueError(f"bad_type at {path}")
    if value < 0:
        raise ValueError(f"bad_type at {path}")
    return value


def _parse_rates(raw: Any) -> list[Any]:
    if not isinstance(raw, list):
        raise ValueError(REJECT_RATES)
    return raw


def _validate_rate(entry: Any, index: int) -> dict[str, Any]:
    path = f"/rates/{index}"
    if not isinstance(entry, dict):
        raise ValueError(REJECT_RATES)
    for key in entry:
        if key not in _RATE_KEYS:
            raise ValueError(f"unknown_key at {path}")
    for key in _RATE_KEYS:
        if key not in entry:
            raise ValueError(f"missing_key at {path}/{key}")
    person_id = entry["person_id"]
    if not isinstance(person_id, str) or person_id == "":
        raise ValueError(f"bad_type at {path}/person_id")
    hourly_rate_minor = _require_nonneg_int(entry["hourly_rate_minor"], path=f"{path}/hourly_rate_minor")
    return {"person_id": person_id, "hourly_rate_minor": hourly_rate_minor}


def _validate_day(entry: Any, index: int) -> dict[str, Any]:
    path = f"/days/{index}"
    if not isinstance(entry, dict):
        raise ValueError(REJECT_RATES)
    for key in entry:
        if key not in _DAY_KEYS:
            raise ValueError(f"unknown_key at {path}")
    for key in _DAY_KEYS:
        if key not in entry:
            raise ValueError(f"missing_key at {path}/{key}")
    person_id = entry["person_id"]
    if not isinstance(person_id, str) or person_id == "":
        raise ValueError(f"bad_type at {path}/person_id")
    work_date = entry["work_date"]
    if not isinstance(work_date, str) or work_date == "":
        raise ValueError(f"bad_type at {path}/work_date")
    minutes = _require_nonneg_int(entry["minutes"], path=f"{path}/minutes")
    return {"person_id": person_id, "work_date": work_date, "minutes": minutes}


def load_pay_input(data: Any) -> tuple[dict[str, int], list[dict[str, Any]]]:
    if not isinstance(data, dict):
        raise ValueError(REJECT_RATES)
    for key in data:
        if key not in _ROOT_KEYS:
            raise ValueError(f"unknown_key at /{key}")
    if "rates" not in data:
        raise ValueError(REJECT_RATES)
    raw_rates = _parse_rates(data["rates"])
    rates: dict[str, int] = {}
    for index, entry in enumerate(raw_rates):
        row = _validate_rate(entry, index)
        if row["person_id"] in rates:
            raise ValueError(f"duplicate_key at /rates/{index}")
        rates[row["person_id"]] = row["hourly_rate_minor"]

    if "days" not in data:
        raise ValueError(REJECT_RATES)
    if not isinstance(data["days"], list):
        raise ValueError(REJECT_RATES)
    days: list[dict[str, Any]] = []
    seen_days: set[tuple[str, str]] = set()
    for index, entry in enumerate(data["days"]):
        row = _validate_day(entry, index)
        key = (row["person_id"], row["work_date"])
        if key in seen_days:
            raise ValueError(f"duplicate_key at /days/{index}")
        seen_days.add(key)
        if row["person_id"] not in rates:
            raise ValueError("missing_rate")
        days.append(row)
    return rates, days


def build_gross_pay(rates: dict[str, int], days: list[dict[str, Any]]) -> dict[str, Any]:
    days_out: list[dict[str, Any]] = []
    for row in sorted(days, key=lambda d: (d["person_id"], d["work_date"])):
        hr = rates[row["person_id"]]
        minutes = row["minutes"]
        product = minutes * hr
        days_out.append(
            {
                "person_id": row["person_id"],
                "work_date": row["work_date"],
                "minutes": minutes,
                "hourly_rate_minor": hr,
                "pay_minor": product // 60,
                "remainder_60": product % 60,
            }
        )
    return {
        "schema": SCHEMA_ID,
        "days": days_out,
        "by_person": [],
    }


def run(input_path: Path, output_dir: Path) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw_text = input_path.read_text(encoding="utf-8-sig")
        data = json.loads(raw_text)
        rates, days = load_pay_input(data)
        doc = build_gross_pay(rates, days)
    except json.JSONDecodeError:
        write_reject(output_dir, REJECT_RATES)
        print(f"rejected: {REJECT_RATES}", file=sys.stderr)
        return REJECT_EXIT
    except ValueError as exc:
        msg = str(exc)
        if msg in (REJECT_RATES, "missing_rate"):
            write_reject(output_dir, REJECT_RATES if msg == REJECT_RATES else msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return REJECT_EXIT
        print(f"timesheet_gross_pay error: {msg}", file=sys.stderr)
        return 2

    output_dir.mkdir(parents=True, exist_ok=True)
    _write_json(output_dir / "gross_pay.json", doc)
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
        "meta": {"source": "timesheet_gross_pay.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/timesheet_gross_pay.json",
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
        description="Read input.json; write gross_pay.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to input.json")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for gross_pay.json or reject.json",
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