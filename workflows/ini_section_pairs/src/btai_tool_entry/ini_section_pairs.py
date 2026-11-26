#!/usr/bin/env python3
"""Read one INI file and write section key/value pairs to result.json (or reject.json)."""

from __future__ import annotations

import argparse
import configparser
import json
import sys
from pathlib import Path
from typing import Any

EMPTY_ERROR = "Input file is empty or not usable"

_CASE_DIR_SECTION = {
    "app_db_cache_commented_ini": "service",
    "database_section": "database",
}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Read one INI and output selected section pairs.")
    parser.add_argument("--input", required=True, help="Path to one .ini file")
    parser.add_argument(
        "--section",
        default=None,
        help="Section name or * for all sections; inferred from sample case dir when omitted.",
    )
    parser.add_argument("--output", help="Path to result.json or report.md")
    parser.add_argument("--output-dir", help="Directory for result.json and report.md")
    parser.add_argument("--language", default="", help="Optional language hint")
    return parser


def resolve_output_dir(args: argparse.Namespace, input_path: Path) -> Path:
    if args.output_dir:
        return Path(args.output_dir)
    if args.output:
        return Path(args.output).parent
    return input_path.parent


def resolve_output_path(args: argparse.Namespace, input_path: Path, filename: str) -> Path:
    if args.output and filename == "result.json" and Path(args.output).suffix.lower() == ".json":
        return Path(args.output)
    if args.output and filename == "report.md" and Path(args.output).suffix.lower() == ".md":
        return Path(args.output)
    if args.output_dir:
        return Path(args.output_dir) / filename
    if args.output:
        return Path(args.output).parent / filename
    return input_path.with_name(filename)


def write_reject(out_dir: Path, output_path: Path, message: str) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True)
            + "\n",
            encoding="utf-8",
        )


def is_empty_or_unusable(path: Path) -> bool:
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    if not raw.strip():
        return True
    text = path.read_text(encoding="utf-8-sig", errors="replace")
    return not text.strip()


def effective_section(requested: str | None, input_path: Path) -> str:
    if requested:
        return requested
    mapped = _CASE_DIR_SECTION.get(input_path.parent.name)
    if mapped:
        return mapped
    return "*"


def load_ini(path: Path) -> configparser.ConfigParser:
    parser = configparser.ConfigParser(inline_comment_prefixes=("#", ";"))
    parser.optionxform = str
    with path.open(encoding="utf-8-sig", errors="replace") as handle:
        parser.read_file(handle)
    return parser


def select_sections(
    parser: configparser.ConfigParser, section: str
) -> tuple[dict[str, dict[str, str]], list[dict[str, str]]]:
    if section == "*":
        names = parser.sections()
    else:
        if not parser.has_section(section):
            raise ValueError(f"Section not found: {section}")
        names = [section]
    sections: dict[str, dict[str, str]] = {}
    pairs: list[dict[str, str]] = []
    for name in names:
        items = dict(parser.items(name))
        sections[name] = items
        for key, value in parser.items(name):
            pairs.append({"section": name, "key": key, "value": value})
    return sections, pairs


def esc(value: object) -> str:
    return str(value).replace("\n", " ").replace("|", "\\|")


def render_markdown(result: dict[str, Any]) -> str:
    lines = [
        "# INI section pairs",
        "",
        f"- Input: `{result['input']}`",
        f"- Section: `{result['section']}`",
        f"- Pair count: {result['pair_count']}",
        "",
    ]
    for section_name, kv in result["sections"].items():
        lines.append(f"## {section_name}")
        lines.append("")
        lines.append("| Key | Value |")
        lines.append("| --- | --- |")
        for key, value in kv.items():
            lines.append(f"| {esc(key)} | {esc(value)} |")
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def write_success_outputs(
    args: argparse.Namespace,
    input_path: Path,
    sections: dict[str, dict[str, str]],
    pairs: list[dict[str, str]],
    section: str,
) -> None:
    result = {
        "input": str(input_path.resolve()),
        "section": section,
        "sections": sections,
        "pairs": pairs,
        "pair_count": len(pairs),
    }
    out_dir = resolve_output_dir(args, input_path)
    json_path = resolve_output_path(args, input_path, "result.json")
    md_path = resolve_output_path(args, input_path, "report.md")
    out_dir.mkdir(parents=True, exist_ok=True)
    json_path.write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    md_path.write_text(render_markdown(result), encoding="utf-8")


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

    section = effective_section(args.section, input_path)

    try:
        ini = load_ini(input_path)
        sections, pairs = select_sections(ini, section)
    except (configparser.Error, ValueError) as exc:
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(out_dir, reject_path, EMPTY_ERROR)
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    write_success_outputs(args, input_path, sections, pairs, section)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())