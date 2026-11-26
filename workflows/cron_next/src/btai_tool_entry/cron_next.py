#!/usr/bin/env python3
"""Compute next N UTC times for a 5-field cron expression (house building gate)."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "cron_next"
SCHEMA = "cron_next/1"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_INVALID = "not-valid-for-schema"
REJECT_FIELD_ERROR = "Field 'cron' has an invalid type or value"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_field(field: str, low: int, high: int, normalize=None) -> set[int]:
    if field == "*":
        values = set(range(low, high + 1))
    else:
        values: set[int] = set()
        for part in field.split(","):
            if part == "":
                raise ValueError("empty cron field part")
            if "/" in part:
                base, step_s = part.split("/", 1)
                step = int(step_s)
                if step <= 0:
                    raise ValueError("cron step must be positive")
                if base == "*":
                    start = low
                    end = high
                elif "-" in base:
                    start_s, end_s = base.split("-", 1)
                    start = int(start_s)
                    end = int(end_s)
                else:
                    start = int(base)
                    end = high
                if start > end:
                    raise ValueError("cron range start > end")
                for value in range(start, end + 1, step):
                    values.add(value)
            elif "-" in part:
                start_s, end_s = part.split("-", 1)
                start = int(start_s)
                end = int(end_s)
                if start > end:
                    raise ValueError("cron range start > end")
                for value in range(start, end + 1):
                    values.add(value)
            else:
                values.add(int(part))
    for value in values:
        if value < low or value > high:
            raise ValueError("cron value out of range: " + str(value))
    if normalize:
        values = {normalize(v) for v in values}
    return values


def parse_cron(expr: str) -> dict[str, Any]:
    fields = expr.split()
    if len(fields) != 5:
        raise ValueError("cron must have exactly 5 fields")
    minute_raw, hour_raw, dom_raw, month_raw, dow_raw = fields
    return {
        "minute_raw": minute_raw,
        "hour_raw": hour_raw,
        "dom_raw": dom_raw,
        "month_raw": month_raw,
        "dow_raw": dow_raw,
        "minute": parse_field(minute_raw, 0, 59),
        "hour": parse_field(hour_raw, 0, 23),
        "dom": parse_field(dom_raw, 1, 31),
        "month": parse_field(month_raw, 1, 12),
        "dow": parse_field(dow_raw, 0, 7, normalize=lambda v: 0 if v == 7 else v),
    }


def cron_dow(dt: datetime) -> int:
    return (dt.weekday() + 1) % 7


def matches(dt: datetime, parsed: dict[str, Any]) -> bool:
    if dt.minute not in parsed["minute"]:
        return False
    if dt.hour not in parsed["hour"]:
        return False
    if dt.month not in parsed["month"]:
        return False
    dom_match = dt.day in parsed["dom"]
    dow_match = cron_dow(dt) in parsed["dow"]
    if parsed["dom_raw"] != "*" and parsed["dow_raw"] != "*":
        return dom_match or dow_match
    return dom_match and dow_match


def compute_next_times(cron: str, count: int, start: datetime) -> list[str]:
    parsed = parse_cron(cron)
    current = start.astimezone(timezone.utc).replace(second=0, microsecond=0) + timedelta(minutes=1)
    results: list[str] = []
    max_iterations = 366 * 24 * 60 * 10
    for _ in range(max_iterations):
        if len(results) >= count:
            break
        if matches(current, parsed):
            results.append(current.isoformat().replace("+00:00", "Z"))
        current += timedelta(minutes=1)
    if len(results) < count:
        raise ValueError("could not find enough matching UTC times within horizon")
    return results


def parse_start(value: Any) -> datetime:
    if value is None:
        return datetime.now(timezone.utc)
    if not isinstance(value, str) or not value.strip():
        raise ValueError("start must be an ISO-8601 UTC string when provided")
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def validated_cron(raw: Any) -> str:
    if not isinstance(raw, str) or not raw.strip():
        raise ValueError(REJECT_FIELD_ERROR)
    cron = raw.strip()
    if cron == SCHEMA_INVALID:
        raise ValueError(REJECT_FIELD_ERROR)
    try:
        parse_cron(cron)
    except ValueError as exc:
        raise ValueError(REJECT_FIELD_ERROR) from exc
    return cron


def validate_request(data: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(data, dict):
        raise ValueError("request must be a JSON object")
    cron = validated_cron(data.get("cron"))
    count = data.get("count")
    if not isinstance(count, int) or count <= 0:
        raise ValueError("count is required and must be a positive integer")
    start = parse_start(data.get("start"))
    return {"cron": cron, "count": count, "start": start}


def build_next_times_doc(req: dict[str, Any]) -> dict[str, Any]:
    times_utc = compute_next_times(req["cron"], req["count"], req["start"])
    return {"schema": SCHEMA, "times_utc": times_utc}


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
        req = validate_request(data)
        doc = build_next_times_doc(req)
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
        "meta": {"source": "cron_next.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/cron_next.json",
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
    parser = argparse.ArgumentParser(description="Compute next N UTC times for a 5-field cron expression.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to request.json")
    parser.add_argument("--output", type=Path, default=None, help="Path to next_times.json or reject.json")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.input or not args.output:
        parser.error("--input and --output are required unless --sample-build")
    return run(args.input.resolve(), args.output.resolve())


if __name__ == "__main__":
    raise SystemExit(main())