#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ALLOWED = {'toctree', 'code-block', 'image'}


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description='Extract selected RST directives from one file.')
    parser.add_argument('--input', dest='input_path', required=True, help='Path to one .rst file.')
    parser.add_argument('--name', choices=['toctree', 'code-block', 'image', 'all'], default='all', help='Directive name to report.')
    parser.add_argument('--output', dest='output_path', default='result.json', help='Path to write result.json.')
    return parser.parse_args(argv)


def extract_directives(path: Path, wanted: str):
    records = []
    text = path.read_text(encoding='utf-8')
    for line_no, raw in enumerate(text.splitlines(), start=1):
        stripped = raw.strip()
        if not stripped.startswith('.. '):
            continue
        rest = stripped[3:].strip()
        if '::' not in rest:
            continue
        directive, arguments = rest.split('::', 1)
        directive = directive.strip()
        arguments = arguments.strip()
        if directive not in ALLOWED:
            continue
        if wanted != 'all' and directive != wanted:
            continue
        records.append({
            'line': line_no,
            'directive': directive,
            'raw': stripped,
            'arguments': arguments,
        })
    return records


def main(argv=None):
    args = parse_args(argv)
    input_path = Path(args.input_path)
    if not input_path.exists():
        print(f'Input not found: {input_path}', file=sys.stderr)
        return 2
    if not input_path.is_file():
        print(f'Input is not a single file: {input_path}', file=sys.stderr)
        return 2
    records = extract_directives(input_path, args.name)
    result = {
        'file': str(input_path),
        'name': args.name,
        'directives': records,
        'count': len(records),
    }
    output_path = Path(args.output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
