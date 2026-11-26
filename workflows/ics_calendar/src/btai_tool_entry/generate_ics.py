#!/usr/bin/env python3
"""Generate calendar.ics from events JSON (house building gate + optional --sample-build)."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "ics_calendar"
EVAL_FORMAT = "btai-house-building-eval/1"

BS = chr(92)
NL = chr(10)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def escape_ical_text(value: object) -> str:
    if value is None:
        return ""
    text = str(value)
    text = text.replace(BS, BS + BS)
    text = text.replace(";", BS + ";")
    text = text.replace(",", BS + ",")
    text = text.replace(NL, BS + "n")
    return text


def format_dt(value: object) -> str | None:
    if value is None:
        return None
    s = str(value).strip()
    if "T" in s and "-" in s:
        try:
            dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
            if dt.tzinfo is not None:
                dt = dt.astimezone(timezone.utc)
                return dt.strftime("%Y%m%dT%H%M%SZ")
            return dt.strftime("%Y%m%dT%H%M%S")
        except ValueError:
            pass
    return s


def fold_line(line: str, limit: int = 75) -> list[str]:
    if len(line) <= limit:
        return [line]
    parts: list[str] = []
    while len(line) > limit:
        parts.append(line[:limit])
        line = " " + line[limit:]
    parts.append(line)
    return parts


def load_events(path: Path) -> list[dict[str, Any]]:
    with path.open("r", encoding="utf-8") as f:
        data = json.load(f)
    if isinstance(data, dict):
        events = data.get("events")
    else:
        events = data
    if not isinstance(events, list):
        raise ValueError("events.json must be a list or contain an events list")
    return events


def validate_events(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for idx, event in enumerate(events):
        if not isinstance(event, dict):
            raise ValueError(f"event {idx} must be an object")
        for field in ("uid", "summary", "dtstart"):
            if not event.get(field):
                raise ValueError(f"event {idx} missing required field: {field}")
        item = dict(event)
        dtstart = format_dt(event.get("dtstart"))
        if not dtstart:
            raise ValueError(f"event {idx} invalid dtstart")
        item["dtstart"] = dtstart
        if event.get("dtend"):
            item["dtend"] = format_dt(event.get("dtend"))
        normalized.append(item)
    return normalized


def map_vevent(event: dict[str, Any]) -> list[str]:
    lines = ["BEGIN:VEVENT"]
    lines.append("UID:" + escape_ical_text(event["uid"]))
    lines.append("SUMMARY:" + escape_ical_text(event["summary"]))
    lines.append("DTSTART:" + event["dtstart"])
    if event.get("dtend"):
        lines.append("DTEND:" + event["dtend"])
    if event.get("description"):
        lines.append("DESCRIPTION:" + escape_ical_text(event["description"]))
    if event.get("location"):
        lines.append("LOCATION:" + escape_ical_text(event["location"]))
    lines.append("END:VEVENT")
    return lines


def build_calendar(events: list[dict[str, Any]]) -> str:
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//BTAI//EN",
    ]
    for event in events:
        lines.extend(map_vevent(event))
    lines.append("END:VCALENDAR")
    folded: list[str] = []
    for line in lines:
        folded.extend(fold_line(line))
    return NL.join(folded) + NL


def write_reject(output_path: Path, message: str) -> None:
    doc = {"ok": False, "error": message}
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run(input_path: Path, output_path: Path) -> None:
    events = validate_events(load_events(input_path))
    ics = build_calendar(events)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(ics, encoding="utf-8")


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
        "meta": {"source": "generate_ics.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/ics_calendar.json",
        "output_kind": "ics",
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
    parser = argparse.ArgumentParser(description="Generate calendar.ics from events.json")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to events.json")
    parser.add_argument("--output", type=Path, default=None, help="Path to calendar.ics")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    try:
        run(args.input, args.output)
        print(f"wrote {args.output}")
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        if args.output.suffix == ".json" or args.output.name == "reject.json":
            write_reject(args.output, str(exc))
            print(f"rejected: {exc}", file=sys.stderr)
            return 0
        print(f"error: {exc}", file=sys.stderr)
        return 1
    except Exception as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())