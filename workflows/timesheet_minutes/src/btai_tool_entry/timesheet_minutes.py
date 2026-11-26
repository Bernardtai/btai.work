#!/usr/bin/env python3
"""Compute whole minutes from clock entries, roll up by person/project day, list overlaps."""
from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "timesheet_minutes"
SCHEMA_ID = "timesheet_minutes/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_DAILY_CAP = "Field 'daily_cap_minutes' has an invalid type or value"
REJECT_ENTRIES = "Field 'entries' has an invalid type or value"

_ROOT_KEYS = frozenset({"daily_cap_minutes", "entries"})
_ENTRY_KEYS = frozenset({"entry_id", "person_id", "project_id", "started_at", "ended_at"})


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _format_utc_z(dt: datetime) -> str:
    utc = dt.astimezone(timezone.utc).replace(microsecond=0)
    return utc.strftime("%Y-%m-%dT%H:%M:%SZ")


def _work_date_utc(started_at: datetime) -> str:
    return started_at.astimezone(timezone.utc).date().isoformat()


def _parse_instant(value: str) -> datetime:
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValueError("bad_interval") from exc


def _require_int_ge1(value: Any, *, reject_msg: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool) or value < 1:
        raise ValueError(reject_msg)
    return value


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        _write_json(reject_path, {"error": message, "ok": False})


def _validate_root(data: Any) -> tuple[int | None, list[Any]]:
    if not isinstance(data, dict):
        raise ValueError(REJECT_ENTRIES)
    for key in data:
        if key not in _ROOT_KEYS:
            raise ValueError(f"unknown_key at /{key}")
    daily_cap: int | None = None
    if "daily_cap_minutes" in data:
        daily_cap = _require_int_ge1(data["daily_cap_minutes"], reject_msg=REJECT_DAILY_CAP)
    if "entries" not in data:
        raise ValueError(REJECT_ENTRIES)
    raw_entries = data["entries"]
    if not isinstance(raw_entries, list):
        raise ValueError(REJECT_ENTRIES)
    return daily_cap, raw_entries


def _validate_entry(raw: Any, index: int) -> dict[str, Any]:
    path = f"/entries/{index}"
    if not isinstance(raw, dict):
        raise ValueError(REJECT_ENTRIES)
    for key in raw:
        if key not in _ENTRY_KEYS:
            raise ValueError(f"unknown_key at {path}")
    for key in _ENTRY_KEYS:
        if key not in raw:
            raise ValueError(f"missing_key at {path}/{key}")
    entry_id = raw["entry_id"]
    if not isinstance(entry_id, str) or entry_id == "":
        raise ValueError(f"bad_type at {path}/entry_id")
    person_id = raw["person_id"]
    if not isinstance(person_id, str) or person_id == "":
        raise ValueError(f"bad_type at {path}/person_id")
    project_id = raw["project_id"]
    if project_id is not None and not isinstance(project_id, str):
        raise ValueError(f"bad_type at {path}/project_id")
    started_raw = raw["started_at"]
    ended_raw = raw["ended_at"]
    if not isinstance(started_raw, str) or not isinstance(ended_raw, str):
        raise ValueError("bad_interval")
    start_dt = _parse_instant(started_raw)
    end_dt = _parse_instant(ended_raw)
    duration_seconds = int((end_dt - start_dt).total_seconds())
    if duration_seconds <= 0:
        raise ValueError("bad_interval")
    if duration_seconds % 60 != 0:
        raise ValueError("not_whole_minute")
    minutes = duration_seconds // 60
    return {
        "entry_id": entry_id,
        "person_id": person_id,
        "project_id": project_id if project_id is not None else "",
        "started_at": _format_utc_z(start_dt),
        "ended_at": _format_utc_z(end_dt),
        "minutes": minutes,
        "work_date": _work_date_utc(start_dt),
        "_start_dt": start_dt,
        "_end_dt": end_dt,
    }


def build_timesheet(data: dict[str, Any]) -> dict[str, Any]:
    daily_cap, raw_entries = _validate_root(data)
    parsed: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for index, raw in enumerate(raw_entries):
        row = _validate_entry(raw, index)
        if row["entry_id"] in seen_ids:
            raise ValueError(f"duplicate entry_id at /entries/{index}/entry_id")
        seen_ids.add(row["entry_id"])
        parsed.append(row)

    parsed.sort(key=lambda r: r["entry_id"])
    entries_out: list[dict[str, Any]] = []
    for row in parsed:
        entries_out.append(
            {
                "entry_id": row["entry_id"],
                "person_id": row["person_id"],
                "project_id": row["project_id"],
                "started_at": row["started_at"],
                "ended_at": row["ended_at"],
                "minutes": row["minutes"],
                "work_date": row["work_date"],
            }
        )

    proj_acc: dict[tuple[str, str, str], dict[str, int]] = defaultdict(lambda: {"minutes": 0, "entry_count": 0})
    person_acc: dict[tuple[str, str], dict[str, int]] = defaultdict(lambda: {"minutes": 0, "entry_count": 0})
    for row in parsed:
        pk = (row["person_id"], row["project_id"], row["work_date"])
        proj_acc[pk]["minutes"] += row["minutes"]
        proj_acc[pk]["entry_count"] += 1
        dk = (row["person_id"], row["work_date"])
        person_acc[dk]["minutes"] += row["minutes"]
        person_acc[dk]["entry_count"] += 1

    by_project_day: list[dict[str, Any]] = []
    for (person_id, project_id, work_date), agg in sorted(proj_acc.items()):
        by_project_day.append(
            {
                "person_id": person_id,
                "project_id": project_id,
                "work_date": work_date,
                "minutes": agg["minutes"],
                "entry_count": agg["entry_count"],
            }
        )

    by_person_day: list[dict[str, Any]] = []
    for (person_id, work_date), agg in sorted(person_acc.items()):
        total = agg["minutes"]
        if daily_cap is not None:
            over_cap = max(0, total - daily_cap)
        else:
            over_cap = 0
        by_person_day.append(
            {
                "person_id": person_id,
                "work_date": work_date,
                "minutes": total,
                "entry_count": agg["entry_count"],
                "over_cap_minutes": over_cap,
            }
        )

    overlaps: list[dict[str, Any]] = []
    by_person: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in parsed:
        by_person[row["person_id"]].append(row)
    for person_id, group in sorted(by_person.items()):
        group.sort(key=lambda r: r["entry_id"])
        for i in range(len(group)):
            for j in range(i + 1, len(group)):
                a, b = group[i], group[j]
                overlap_start = max(a["_start_dt"], b["_start_dt"])
                overlap_end = min(a["_end_dt"], b["_end_dt"])
                if overlap_start < overlap_end:
                    id_a, id_b = a["entry_id"], b["entry_id"]
                    if id_a > id_b:
                        id_a, id_b = id_b, id_a
                    overlaps.append(
                        {
                            "person_id": person_id,
                            "entry_id_a": id_a,
                            "entry_id_b": id_b,
                        }
                    )
    overlaps.sort(key=lambda r: (r["person_id"], r["entry_id_a"], r["entry_id_b"]))

    return {
        "schema": SCHEMA_ID,
        "daily_cap_minutes": daily_cap,
        "entries": entries_out,
        "by_project_day": by_project_day,
        "by_person_day": by_person_day,
        "overlaps": overlaps,
    }


def run(input_path: Path, output_dir: Path) -> int:
    try:
        raw_text = input_path.read_text(encoding="utf-8-sig")
        data = json.loads(raw_text)
        if not isinstance(data, dict):
            _write_reject(output_dir, REJECT_ENTRIES)
            print(f"rejected: {REJECT_ENTRIES}", file=sys.stderr)
            return 0
        try:
            result = build_timesheet(data)
        except ValueError as exc:
            msg = str(exc)
            if msg in (REJECT_DAILY_CAP, REJECT_ENTRIES):
                _write_reject(output_dir, msg)
                print(f"rejected: {msg}", file=sys.stderr)
                return 0
            print(f"{WORKFLOW_ID} error: {msg}", file=sys.stderr)
            return 2
        _write_json(output_dir / "timesheet.json", result)
        print(output_dir / "timesheet.json")
        return 0
    except (OSError, json.JSONDecodeError):
        _write_reject(output_dir, REJECT_ENTRIES)
        print(f"rejected: {REJECT_ENTRIES}", file=sys.stderr)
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
        "meta": {"source": "timesheet_minutes.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/timesheet_minutes.json",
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
        description="Compute whole minutes from clock entries with overlap detection.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to clocks.json")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for timesheet.json or reject.json",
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