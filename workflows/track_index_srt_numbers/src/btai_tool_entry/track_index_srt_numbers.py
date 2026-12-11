#!/usr/bin/env python3
"""Check SRT cue indexes increase by one and report the first gap."""

from __future__ import annotations

import argparse
import json
import re
import shutil
from pathlib import Path
from typing import Any

SRT_INDEX_RE = re.compile(r"^\s*(\d+)\s*$")
REJECT_NO_CUES = "Input file is empty or contains no SubRip cue index blocks"


def write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def mirror_input(input_path: Path, output_dir: Path) -> None:
    dest = output_dir / input_path.name
    if input_path.resolve() != dest.resolve():
        shutil.copy2(input_path, dest)


def reject(output_dir: Path, error: str, *, input_path: Path | None = None) -> int:
    if input_path is not None:
        mirror_input(input_path, output_dir)
    write_json(output_dir / "reject.json", {"ok": False, "error": error})
    return 2


def parse_srt_indexes(text: str) -> list[int]:
    if text.startswith("\ufeff"):
        text = text[1:]
    stripped = text.strip()
    if not stripped:
        return []
    blocks = re.split(r"\n\s*\n", stripped)
    indexes: list[int] = []
    for block in blocks:
        lines = [ln.rstrip("\r") for ln in block.splitlines() if ln.strip()]
        if not lines:
            continue
        m = SRT_INDEX_RE.match(lines[0].strip())
        if not m:
            continue
        indexes.append(int(m.group(1)))
    return indexes


def first_gap_detail(indexes: list[int]) -> dict[str, int] | None:
    if not indexes:
        return None
    if indexes[0] != 1:
        return {
            "after_index": 0,
            "expected_next": 1,
            "actual_next": indexes[0],
        }
    for i in range(1, len(indexes)):
        prev, cur = indexes[i - 1], indexes[i]
        if cur != prev + 1:
            return {
                "after_index": prev,
                "expected_next": prev + 1,
                "actual_next": cur,
            }
    return None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Check SRT cue indexes and report the first gap."
    )
    parser.add_argument("--input", required=True, help="Path to one .srt file")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--output", help="Path to result.json")
    group.add_argument("--output-dir", help="Directory for result.json or reject.json")
    parser.add_argument(
        "--encoding", default="utf-8", help="Input encoding (default: utf-8)"
    )
    args = parser.parse_args(argv)

    input_path = Path(args.input)
    if args.output:
        output_dir = Path(args.output).parent
        result_path = Path(args.output)
    else:
        output_dir = Path(args.output_dir)
        result_path = output_dir / "result.json"

    if not input_path.is_file():
        return reject(output_dir, f"Input file not found: {input_path}", input_path=None)

    try:
        text = input_path.read_text(encoding=args.encoding)
    except UnicodeDecodeError:
        text = input_path.read_text(encoding="utf-8", errors="replace")

    output_dir.mkdir(parents=True, exist_ok=True)
    mirror_input(input_path, output_dir)

    indexes = parse_srt_indexes(text)
    if not indexes:
        return reject(output_dir, REJECT_NO_CUES, input_path=input_path)

    gap = first_gap_detail(indexes)
    write_json(result_path, {"ok": True, "first_gap": gap})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())