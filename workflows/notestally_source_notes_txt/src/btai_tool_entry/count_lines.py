#!/usr/bin/env python3
'''Count line statistics for NoteStally-style source_notes.txt.

Planning-stage draft. Python 3.11+ standard library only.
'''
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='Count total and nonempty lines in source_notes.txt.')
    parser.add_argument('--input', default='source_notes.txt', help='Path to source_notes.txt (default: source_notes.txt).')
    parser.add_argument('--output-dir', default='.', help='Directory for result.json or reject.json (default: current directory).')
    return parser.parse_args(argv)


def write_json(path: Path, payload: dict, indent: int = 2) -> None:
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=indent) + '\n', encoding='utf-8')


def resolve_input(path_str: str) -> Path:
    path = Path(path_str)
    if not path.exists():
        raise ValueError(f'input file does not exist: {path}')
    if not path.is_file():
        raise ValueError(f'input path is not a regular file: {path}')
    return path


def read_source_text(path: Path) -> str:
    data = path.read_bytes()
    try:
        text = data.decode('utf-8', errors='strict')
    except UnicodeDecodeError as exc:
        raise ValueError(f'input is not valid UTF-8: {exc}') from exc
    if '\x00' in text:
        raise ValueError(
            f'{path.name} contains an embedded NUL (0x00) byte; '
            'input must be plain UTF-8 text without null bytes'
        )
    return text


def compute_counts(text: str) -> tuple[int, int]:
    lines = text.splitlines()
    total_lines = len(lines)
    nonempty_lines = sum(1 for line in lines if line.strip())
    return total_lines, nonempty_lines


def build_result(source_name: str, total_lines: int, nonempty_lines: int) -> dict:
    return {
        'ok': True,
        'source': source_name,
        'total_lines': total_lines,
        'nonempty_lines': nonempty_lines,
    }


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    try:
        input_path = resolve_input(args.input)
        text = read_source_text(input_path)
        total_lines, nonempty_lines = compute_counts(text)
        result = build_result(input_path.name, total_lines, nonempty_lines)
        write_json(output_dir / 'result.json', result)
        return 0
    except Exception as exc:
        reject = {'ok': False, 'error': str(exc)}
        write_json(output_dir / 'reject.json', reject)
        print(f'rejected: {exc}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
