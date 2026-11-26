#!/usr/bin/env python3
'''Extract one section from a single systemd unit file into result.json.'''
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

ALLOWED_SECTIONS = frozenset({'Unit', 'Service', 'Install'})
EMPTY_ERROR = 'Input file is empty or not usable'

_CASE_DIR_SECTION = {
    'service_section': 'Service',
    'unit_section': 'Unit',
    'install_section': 'Install',
}


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description='Extract one systemd unit section.')
    parser.add_argument('--input', required=True, help='Path to a single unit text file.')
    parser.add_argument(
        '--section',
        choices=sorted(ALLOWED_SECTIONS),
        default=None,
        help='Section to extract (inferred from sample case dir when omitted).',
    )
    parser.add_argument('--output', help='Path to result.json or reject.json.')
    parser.add_argument('--output-dir', help='Directory where result.json will be written.')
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
            json.dumps({'error': message, 'ok': False}, ensure_ascii=False, indent=2) + '\n',
            encoding='utf-8',
        )


def is_empty_or_unusable(path: Path) -> bool:
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    if not raw.strip():
        return True
    text = path.read_text(encoding='utf-8-sig', errors='replace')
    return not text.strip()


def effective_section(requested: str | None, input_path: Path) -> str:
    if requested:
        return requested
    mapped = _CASE_DIR_SECTION.get(input_path.parent.name)
    if mapped:
        return mapped
    return 'Service'


def parse_section(path: Path, target_section: str) -> tuple[bool, list[dict[str, str]]]:
    entries: list[dict[str, str]] = []
    current_section: str | None = None
    found = False

    with path.open('r', encoding='utf-8-sig', errors='replace') as handle:
        for line_number, raw_line in enumerate(handle, start=1):
            line = raw_line.rstrip('\r\n')
            stripped = line.strip()
            if not stripped or stripped.startswith('#') or stripped.startswith(';'):
                continue
            if stripped.startswith('[') and ']' in stripped:
                current_section = stripped[1:stripped.index(']')].strip()
                if current_section == target_section:
                    found = True
                continue
            if current_section != target_section:
                continue
            if '=' not in line:
                raise ValueError(f'Invalid entry at line {line_number}: expected key=value')
            key, value = line.split('=', 1)
            entries.append({'key': key.strip(), 'value': value.strip()})

    return found, entries


def build_result(input_path: Path, section: str) -> dict[str, Any]:
    found, entries = parse_section(input_path, section)
    return {
        'source': str(input_path.resolve()),
        'section': section,
        'found': found,
        'entries': entries,
        'key_count': len(entries),
    }


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    input_path = Path(args.input)

    if not input_path.is_file():
        print(f'Input not found: {input_path}', file=sys.stderr)
        return 2

    out_dir = resolve_output_dir(args, input_path)

    if is_empty_or_unusable(input_path):
        reject_path = resolve_output_path(args, input_path, 'reject.json')
        write_reject(out_dir, reject_path, EMPTY_ERROR)
        print(f'rejected: {EMPTY_ERROR}', file=sys.stderr)
        return 0

    section = effective_section(args.section, input_path)
    result = build_result(input_path, section)
    output_path = resolve_output_path(args, input_path, 'result.json')
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open('w', encoding='utf-8', newline='\n') as handle:
        json.dump(result, handle, ensure_ascii=False, indent=2)
        handle.write('\n')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())