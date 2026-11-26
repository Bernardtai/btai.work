#!/usr/bin/env python3
"""Read a single font file and write the requested name record as result.json."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

try:
    from fontTools.ttLib import TTFont
except ImportError:  # pragma: no cover
    TTFont = None  # type: ignore

ALLOWED_NAME_IDS = (1, 2, 4, 6)
EMPTY_ERROR = "Input file is empty or not usable"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Read a single TTF/OTF font and output the requested name record as JSON."
    )
    parser.add_argument("--input", required=True, help="Path to a single .ttf/.otf font file.")
    parser.add_argument(
        "--name-id",
        type=int,
        default=1,
        help="Name ID to read (1, 2, 4, or 6); defaults to 1.",
    )
    parser.add_argument("--output", help="Path to result.json or reject.json.")
    parser.add_argument(
        "--output-dir",
        help="Directory for result.json or reject.json when --output is omitted.",
    )
    parser.add_argument("--lang", help="User language preference for messages and notes.")
    return parser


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
    return len(raw.strip()) == 0


def decode_record(record: Any) -> Optional[str]:
    try:
        return record.toUnicode()
    except Exception:
        return None


def score_record_dict(item: Dict[str, Any]) -> tuple:
    platform = item.get("platform_id", 999)
    encoding = item.get("encoding_id", 999)
    language = item.get("language_id", 0xFFFF)
    score = 0
    if platform == 3:
        score += 0
    elif platform == 1:
        score += 100
    else:
        score += 500
    if encoding in (1, 10):
        score += 0
    else:
        score += 50
    if language == 0x409:
        score += 0
    elif language == 0:
        score += 10
    else:
        score += 20
    return (score, platform, encoding, language)


def extract_name_records(font: Any, name_id: int) -> List[Dict[str, Any]]:
    if "name" not in font:
        return []
    records: List[Dict[str, Any]] = []
    for record in font["name"].names:
        if record.nameID != name_id:
            continue
        text = decode_record(record)
        if text is None:
            continue
        records.append(
            {
                "name_id": name_id,
                "name_string": text,
                "platform_id": getattr(record, "platformID", None),
                "encoding_id": getattr(record, "platEncID", None),
                "language_id": getattr(record, "langID", None),
            }
        )
    records.sort(key=score_record_dict)
    return records


def main(argv: Optional[List[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if TTFont is None:
        print("fontTools is required. Install with: pip install fonttools", file=sys.stderr)
        return 2

    name_id = args.name_id
    if name_id not in ALLOWED_NAME_IDS:
        print(f"name-id must be one of {ALLOWED_NAME_IDS}", file=sys.stderr)
        return 2

    input_path = Path(args.input)
    if not input_path.is_file():
        print(f"Input file not found: {input_path}", file=sys.stderr)
        return 2

    out_dir = resolve_output_dir(args, input_path)

    if is_empty_or_unusable(input_path):
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(out_dir, reject_path, EMPTY_ERROR)
        print(f"rejected: {EMPTY_ERROR}", file=sys.stderr)
        return 0

    try:
        font = TTFont(input_path, lazy=True)
    except Exception as exc:
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(out_dir, reject_path, EMPTY_ERROR)
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    records = extract_name_records(font, name_id)
    result: Dict[str, Any] = {
        "source_file": input_path.name,
        "name_id": name_id,
        "name_string": records[0]["name_string"] if records else None,
        "records": records,
        "language": args.lang or "und",
    }

    if args.output:
        out_path = Path(args.output)
    else:
        out_dir.mkdir(parents=True, exist_ok=True)
        out_path = out_dir / "result.json"

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())