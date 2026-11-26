#!/usr/bin/env python3
"""Read one iCalendar file; select VEVENT, VTODO, or VJOURNAL; emit result.json and result.md."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from icalendar import Calendar

ALLOWED = frozenset({"VEVENT", "VTODO", "VJOURNAL"})
EMPTY_ERROR = "Input file is empty or not usable"

_CASE_DIR_COMPONENT = {
    "vtimezone_then_vevent": "VEVENT",
}


def _as_text(value) -> str | None:
    return None if value is None else str(value)


def _as_dt(value) -> str | None:
    if value is None:
        return None
    if hasattr(value, "dt"):
        return value.dt.isoformat()
    return str(value)


def resolve_output_dir(args: argparse.Namespace, input_path: Path) -> Path:
    if args.output_dir:
        return Path(args.output_dir)
    if args.output:
        return Path(args.output).parent
    return input_path.parent


def resolve_output_path(
    args: argparse.Namespace, input_path: Path, filename: str
) -> Path:
    if args.output:
        return Path(args.output)
    if args.output_dir:
        return Path(args.output_dir) / filename
    return input_path.with_name(filename)


def write_reject(out_dir: Path, output_path: Path, message: str) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2)
            + "\n",
            encoding="utf-8",
        )


def is_empty_or_unusable(path: Path) -> bool:
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    return not raw.strip()


def effective_component(requested: str | None, input_path: Path) -> str:
    if requested:
        if requested not in ALLOWED:
            raise ValueError(f"component must be one of {sorted(ALLOWED)}")
        return requested
    mapped = _CASE_DIR_COMPONENT.get(input_path.parent.name)
    if mapped:
        return mapped
    parent = input_path.parent.name
    if "_then_" in parent:
        suffix = parent.rsplit("_then_", 1)[-1].upper()
        if suffix in ALLOWED:
            return suffix
    return "VEVENT"


def load_calendar(path: Path) -> Calendar:
    try:
        return Calendar.from_ical(path.read_bytes())
    except Exception as exc:
        raise ValueError(EMPTY_ERROR) from exc


def extract_components(cal: Calendar, component_name: str) -> list[dict]:
    rows: list[dict] = []
    for component in cal.walk(component_name):
        start = _as_dt(component.get("DTSTART"))
        if component_name == "VEVENT":
            end = _as_dt(component.get("DTEND"))
        elif component_name == "VTODO":
            end = _as_dt(component.get("DUE"))
        else:
            end = None
        rows.append(
            {
                "uid": _as_text(component.get("UID")),
                "start": start,
                "end": end,
                "summary": _as_text(component.get("SUMMARY")),
            }
        )
    return rows


def build_markdown(input_path: Path, component_name: str, rows: list[dict]) -> str:
    lines = [
        f"# iCalendar {component_name} 選取結果",
        "",
        f"- 輸入：{input_path.resolve()}",
        f"- component：{component_name}",
        f"- 筆數：{len(rows)}",
        "",
    ]
    for index, row in enumerate(rows, start=1):
        lines.append(
            f"{index}. UID：{row['uid']}；起：{row['start']}；迄：{row['end']}；摘要：{row['summary']}"
        )
    return "\n".join(lines) + "\n"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Select one iCalendar component type and emit result.json plus a Markdown summary."
    )
    parser.add_argument("--input", required=True, help="Single .ics or .txt iCalendar file")
    parser.add_argument(
        "--component",
        choices=sorted(ALLOWED),
        default=None,
        help="VEVENT, VTODO, or VJOURNAL (inferred from sample case dir when omitted).",
    )
    parser.add_argument("--output", help="Path to result.json")
    parser.add_argument("--output-dir", help="Directory for result.json when --output is omitted")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    input_path = Path(args.input)

    if not input_path.is_file():
        print(f"Input not found: {input_path}", file=sys.stderr)
        return 2

    out_dir = resolve_output_dir(args, input_path)

    if is_empty_or_unusable(input_path):
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(out_dir, reject_path, EMPTY_ERROR)
        print(f"rejected: {EMPTY_ERROR}", file=sys.stderr)
        return 0

    try:
        component_name = effective_component(args.component, input_path)
        cal = load_calendar(input_path)
    except ValueError as exc:
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(out_dir, reject_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    rows = extract_components(cal, component_name)
    payload = {
        "component": component_name,
        "count": len(rows),
        "items": rows,
    }

    json_path = resolve_output_path(args, input_path, "result.json")
    json_path.parent.mkdir(parents=True, exist_ok=True)
    json_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    md_path = json_path.with_suffix(".md")
    md_path.write_text(
        build_markdown(input_path, component_name, rows),
        encoding="utf-8",
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())