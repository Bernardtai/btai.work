#!/usr/bin/env python3
"""Extract RST directives (toctree, code-block, image) with line numbers into result.json."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ALLOWED = frozenset({"toctree", "code-block", "image"})
EMPTY_ERROR = "Input file is empty or not usable"

_CASE_DIR_NAME = {
    "toctree_directive": "toctree",
}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Extract selected RST directives from one file."
    )
    parser.add_argument("--input", required=True, help="Path to one .rst file.")
    parser.add_argument(
        "--name",
        choices=("toctree", "code-block", "image", "all"),
        default="all",
        help="Directive name to report.",
    )
    parser.add_argument("--output", help="Path to result.json or reject.json.")
    parser.add_argument(
        "--output-dir",
        help="Directory for result.json or reject.json.",
    )
    return parser


def resolve_output_dir(args: argparse.Namespace, input_path: Path) -> Path:
    if args.output_dir:
        return Path(args.output_dir)
    if args.output:
        return Path(args.output).parent
    return input_path.parent


def resolve_output_path(args: argparse.Namespace, input_path: Path, filename: str) -> Path:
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
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )


def is_empty_or_unusable(path: Path) -> bool:
    try:
        raw = path.read_text(encoding="utf-8")
    except OSError:
        return True
    return not raw.strip()


def effective_name(requested: str, input_path: Path) -> str:
    if requested != "all":
        return requested
    mapped = _CASE_DIR_NAME.get(input_path.parent.name)
    if mapped:
        return mapped
    return requested


def extract_directives(path: Path, wanted: str) -> list[dict[str, object]]:
    records: list[dict[str, object]] = []
    text = path.read_text(encoding="utf-8")
    for line_no, raw in enumerate(text.splitlines(), start=1):
        stripped = raw.strip()
        if not stripped.startswith(".. "):
            continue
        rest = stripped[3:].strip()
        if "::" not in rest:
            continue
        directive, arguments = rest.split("::", 1)
        directive = directive.strip()
        arguments = arguments.strip()
        if directive not in ALLOWED:
            continue
        if wanted != "all" and directive != wanted:
            continue
        records.append(
            {
                "line": line_no,
                "directive": directive,
                "raw": stripped,
                "arguments": arguments,
            }
        )
    return records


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

    name = effective_name(args.name, input_path)
    records = extract_directives(input_path, name)
    result = {
        "file": str(input_path.resolve()),
        "name": name,
        "directives": records,
        "count": len(records),
    }

    output_path = resolve_output_path(args, input_path, "result.json")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())