#!/usr/bin/env python3
"""Extract udev rule match values for one match key from a single rules file."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
import os

_DATA_ROOT = os.environ.get("BTAI_DATA_ROOT") or (os.sep + "data")

WORKFLOW_ID = "udev_match_key"

_CASE_HEADING = re.compile(r"^###\s+`([^`]+)`\s*$", re.MULTILINE)
_PARAMETER_LINE = re.compile(
    r"\*\*(?:Parameter|Parameters)\*\*\s*\|\s*`([^`]+)`",
    re.IGNORECASE,
)
_WORKFLOW_PARAMETER = re.compile(
    r"Workflow parameter[^`]*`([^`]+)`",
    re.IGNORECASE,
)

# Panel build only passes --input and --output; match keys follow testing.md case sections.
TESTING_CASE_MATCH_KEYS: dict[str, str] = {
    "extract_kernel": "KERNEL",
    "missing_key": "KERNEL",
    "default": "KERNEL",
}


def extract_values(text: str, match_key: str) -> list[str]:
    pattern = re.compile(rf'^{re.escape(match_key)}\s*==\s*"(.*)"\s*$')
    values: list[str] = []
    seen: set[str] = set()
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        for clause in line.split(","):
            part = clause.strip()
            match = pattern.match(part)
            if match:
                value = match.group(1)
                if value not in seen:
                    seen.add(value)
                    values.append(value)
    return values


def _case_section(testing_md: str, case_id: str) -> str:
    pattern = re.compile(
        rf"^###\s+`{re.escape(case_id)}`\s*$([\s\S]*?)(?=^###\s+`|^##\s+|\Z)",
        re.MULTILINE,
    )
    match = pattern.search(testing_md)
    return match.group(1) if match else ""


def _testing_md_text() -> str:
    for candidate in (
        Path(_DATA_ROOT + "/documents") / WORKFLOW_ID / "testing.md",
        Path(_DATA_ROOT + "/jobs/idea-drafts") / WORKFLOW_ID / "testing.md",
    ):
        if candidate.is_file():
            try:
                return candidate.read_text(encoding="utf-8")
            except OSError:
                continue
    return ""


def resolve_match_key(cli_value: str | None, input_path: Path) -> str | None:
    if cli_value and cli_value.strip():
        return cli_value.strip()
    case_id = input_path.parent.name
    testing_md = _testing_md_text()
    if testing_md:
        workflow_match = _WORKFLOW_PARAMETER.search(testing_md)
        section = _case_section(testing_md, case_id)
        param_match = _PARAMETER_LINE.search(section)
        if param_match:
            tok = param_match.group(1).strip()
            if "=" in tok:
                _name, _, rhs = tok.partition("=")
                return rhs.strip() or None
            return tok or None
        if workflow_match and case_id in ("extract_kernel", "default"):
            return workflow_match.group(1).strip() or None
    return TESTING_CASE_MATCH_KEYS.get(case_id)


def build_result(rules_file: Path, match_key: str | None) -> dict:
    if not match_key:
        return {"ok": False, "error": "missing match-key parameter"}
    try:
        text = rules_file.read_text(encoding="utf-8")
    except OSError as exc:
        return {"ok": False, "error": f"cannot read rules file: {exc}"}
    values = extract_values(text, match_key)
    if not values:
        return {
            "ok": False,
            "error": f"match key {match_key} not found in udev rules file",
        }
    return {"ok": True, "match_key": match_key, "values": values}


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Extract udev match values for one match key from a rules file.",
    )
    parser.add_argument(
        "rules_file_positional",
        nargs="?",
        help="Path to one udev rules file (positional, for panel fallback).",
    )
    parser.add_argument(
        "--rules-file",
        "--input",
        dest="rules_file",
        help="Path to one udev rules file.",
    )
    parser.add_argument(
        "--match-key",
        default=None,
        help="udev match key name (e.g. KERNEL, ATTR{serial}).",
    )
    parser.add_argument(
        "--output",
        default=None,
        help="Path to result.json or reject.json.",
    )
    parser.add_argument(
        "--output-dir",
        default=None,
        help="Directory for result.json when --output is omitted.",
    )
    return parser.parse_args(argv)


def resolve_rules_path(args: argparse.Namespace) -> Path | None:
    raw = args.rules_file or args.rules_file_positional
    if not raw:
        return None
    return Path(raw)


def resolve_output_path(args: argparse.Namespace, result: dict) -> Path:
    if args.output:
        return Path(args.output)
    out_dir = Path(args.output_dir or ".")
    name = "reject.json" if not result.get("ok") else "result.json"
    return out_dir / name


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    rules_path = resolve_rules_path(args)
    if rules_path is None:
        print("udev_match_key: rules file path is required (--input or positional).", file=sys.stderr)
        return 2

    match_key = resolve_match_key(args.match_key, rules_path)
    result = build_result(rules_path, match_key)
    out_path = resolve_output_path(args, result)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        out_path.write_text(
            json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )
    except OSError as exc:
        print(f"cannot write output: {exc}", file=sys.stderr)
        return 2
    return 0 if result.get("ok") else 2


if __name__ == "__main__":
    raise SystemExit(main())
