#!/usr/bin/env python3
'''First-version draft for pymdown_snippet_expand.

Scope: offline --8<-- snippet expansion with recursive cycle detection and
missing-file reporting.
'''
from __future__ import annotations

import argparse
import json
from pathlib import Path

QUOTE = chr(34)
REJECT_EMPTY = 'Input file is empty or not usable'
SNIPPET_REFERENCE = 'https://facelessuser.github.io/pymdown-extensions/extensions/snippets/'
SNIPPET_NOTES = (
    'Offline expansion replaces local --8<-- file references only; '
    'URL snippets are out of scope.'
)


def input_unusable(path: Path) -> bool:
    if not path.is_file():
        return True
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    if not raw.strip():
        return True
    try:
        text = raw.decode('utf-8-sig')
    except UnicodeDecodeError:
        return True
    return not text.strip()


def write_reject(out_dir: Path, message: str) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    reject_path = out_dir / 'reject.json'
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        doc = {'error': message, 'ok': False}
        reject_path.write_text(
            json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + '\n',
            encoding='utf-8',
        )
    return reject_path


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description='Expand pymdown snippets offline.')
    parser.add_argument('input', help='Source markdown file, e.g. doc.md')
    parser.add_argument('--output-dir', default='.', help='Directory for expanded.md')
    parser.add_argument('--base-path', default=None, help='Base path for relative snippet refs')
    return parser.parse_args(argv)


def parse_snippet_line(line):
    raw = line.strip()
    if not raw.startswith('--8<--'):
        return None
    rest = raw[len('--8<--'):].strip()
    if rest.startswith('['):
        return ('section', rest)
    if not rest.startswith(QUOTE):
        return None
    end = rest.find(QUOTE, 1)
    if end < 0:
        return None
    ref = rest[1:end]
    start = None
    end_section = None
    if ':' in ref:
        parts = ref.split(':')
        ref = parts[0]
        if len(parts) > 1:
            start = parts[1]
        if len(parts) > 2:
            end_section = parts[2]
    return ('include', ref, start, end_section)


def slice_section(text, start, end):
    if not start and not end:
        return text
    lines = text.splitlines(keepends=True)
    out = []
    active = False
    for line in lines:
        raw = line.strip()
        if start and raw == '--8<-- [start:' + start + ']':
            active = True
            continue
        if end and raw == '--8<-- [end:' + end + ']':
            active = False
            continue
        if active or (not start and not end):
            out.append(line)
    return ''.join(out)


def resolve_ref(base_path, ref):
    path = Path(ref)
    if path.is_absolute():
        return path.resolve()
    return (base_path / path).resolve()


def expand_file(target, base_path, stack, missing, cycles, replaced_count):
    resolved = target.resolve()
    if resolved in stack:
        rel = str(resolved)
        cycles.append(rel)
        return '<!-- cycle detected: ' + rel + ' -->\n'
    if not resolved.exists() or not resolved.is_file():
        missing.append(str(resolved))
        return '<!-- missing snippet: ' + str(resolved) + ' -->\n'

    stack.append(resolved)
    text = resolved.read_text(encoding='utf-8')
    out = []
    for line in text.splitlines(keepends=True):
        parsed = parse_snippet_line(line)
        if parsed is None:
            out.append(line)
            continue
        if parsed[0] == 'section':
            out.append(line)
            continue
        _, ref, start, end_section = parsed
        child = resolve_ref(base_path, ref)
        replaced_count[0] += 1
        child_text = expand_file(child, base_path, stack, missing, cycles, replaced_count)
        out.append(slice_section(child_text, start, end_section))
    stack.pop()
    return ''.join(out)


def build_snippet_report(missing, replaced_count: int) -> dict:
    return {
        'schema': 'snippet_report/1',
        'expanded': True,
        'missing': list(missing),
        'replaced_count': replaced_count,
        'reference': SNIPPET_REFERENCE,
        'notes': SNIPPET_NOTES,
    }


def main(argv=None):
    import sys

    args = parse_args(argv)
    input_path = Path(args.input).resolve()
    output_dir = Path(args.output_dir).resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    if input_unusable(input_path):
        reject_path = write_reject(output_dir, REJECT_EMPTY)
        print(reject_path)
        print(f'rejected: {REJECT_EMPTY}', file=sys.stderr)
        return 0

    base_path = Path(args.base_path).resolve() if args.base_path else input_path.parent

    missing = []
    cycles = []
    replaced_count = [0]
    expanded = expand_file(input_path, base_path, [], missing, cycles, replaced_count)

    expanded_path = output_dir / 'expanded.md'
    expanded_path.write_text(expanded, encoding='utf-8')

    report = build_snippet_report(missing, replaced_count[0])
    report_path = output_dir / 'snippet_report.json'
    report_path.write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + '\n',
        encoding='utf-8',
    )

    print('wrote', expanded_path)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
