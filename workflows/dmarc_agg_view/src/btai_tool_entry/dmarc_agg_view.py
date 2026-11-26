#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import shutil
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

VIEWS = frozenset({'sources', 'dispositions', 'dkim'})
REJECT_XML = 'XML input lacks required document structure'


def local_name(tag: str) -> str:
    return tag.rsplit('}', 1)[-1] if '}' in tag else tag


def child_elements(elem, name: str):
    return [c for c in list(elem) if local_name(c.tag) == name]


def first_child(elem, name: str):
    for c in list(elem):
        if local_name(c.tag) == name:
            return c
    return None


def child_text(elem, name: str) -> str:
    c = first_child(elem, name)
    if c is None:
        return ''
    return (c.text or '').strip()


def effective_view(requested: str | None, input_path: Path) -> str:
    if requested:
        if requested not in VIEWS:
            raise ValueError(f'view must be one of {sorted(VIEWS)}')
        return requested
    parent = input_path.parent.name
    if parent.endswith('_view'):
        candidate = parent[: -len('_view')]
        if candidate in VIEWS:
            return candidate
    return 'sources'


def validate_dmarc_root(path: Path) -> ET.Element:
    try:
        tree = ET.parse(path)
    except ET.ParseError as exc:
        raise ValueError(REJECT_XML) from exc
    root = tree.getroot()
    if local_name(root.tag) != 'feedback':
        raise ValueError(REJECT_XML)
    return root


def parse_records(root: ET.Element) -> list[dict]:
    records = []
    for elem in root.iter():
        if local_name(elem.tag) != 'record':
            continue
        source_ip = ''
        disposition = ''
        for row in child_elements(elem, 'row'):
            source_ip = child_text(row, 'source_ip')
            policy = first_child(row, 'policy_evaluated')
            if policy is not None:
                disposition = child_text(policy, 'disposition')
        dkim_results = []
        for auth in child_elements(elem, 'auth_results'):
            for dkim in child_elements(auth, 'dkim'):
                dkim_results.append(child_text(dkim, 'result'))
        records.append({'source_ip': source_ip, 'disposition': disposition, 'dkim_results': dkim_results})
    return records


def compute_counts(records: list[dict], view: str) -> list[dict]:
    if view == 'sources':
        counter = Counter(r.get('source_ip', '') for r in records)
        return [{'source_ip': key, 'count': value} for key, value in sorted(counter.items())]
    if view == 'dispositions':
        counter = Counter(r.get('disposition', '') for r in records)
        return [{'disposition': key, 'count': value} for key, value in sorted(counter.items())]
    if view == 'dkim':
        counter = Counter()
        for record in records:
            for result in record.get('dkim_results', []):
                counter[result] += 1
        return [{'dkim_result': key, 'count': value} for key, value in sorted(counter.items())]
    raise ValueError('Unsupported view: ' + view)


def write_reject(output_path: Path, message: str) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.write_text(
            json.dumps({'error': message, 'ok': False}, ensure_ascii=False, indent=2) + '\n',
            encoding='utf-8',
        )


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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='Read one DMARC aggregate XML and emit a view count JSON.')
    parser.add_argument('--input', required=True, help='Path to the single DMARC aggregate XML/TXT file.')
    parser.add_argument(
        '--view',
        choices=sorted(VIEWS),
        help='View to count (inferred from sample case directory when omitted).',
    )
    parser.add_argument('--output', help='Optional result.json or reject.json path.')
    parser.add_argument('--output-dir', help='Optional directory for result.json or reject.json.')
    args = parser.parse_args(argv)
    if args.output and args.output_dir:
        parser.error('Use either --output or --output-dir, not both.')

    input_path = Path(args.input)
    if not input_path.is_file():
        print(f'Input not found: {input_path}', file=sys.stderr)
        return 2

    try:
        root = validate_dmarc_root(input_path)
    except ValueError as exc:
        reject_path = resolve_output_path(args, input_path, 'reject.json')
        write_reject(reject_path, str(exc))
        print(f'rejected: {exc}', file=sys.stderr)
        return 0

    try:
        view = effective_view(args.view, input_path)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    records = parse_records(root)
    counts = compute_counts(records, view)
    result = {
        'view': view,
        'input': str(input_path.resolve()),
        'record_count': len(records),
        'counts': counts,
    }
    out_dir = resolve_output_dir(args, input_path)
    out_dir.mkdir(parents=True, exist_ok=True)
    staged_input = out_dir / input_path.name
    if input_path.resolve() != staged_input.resolve():
        shutil.copy2(input_path, staged_input)
    output_path = resolve_output_path(args, input_path, 'result.json')
    with output_path.open('w', encoding='utf-8') as handle:
        json.dump(result, handle, ensure_ascii=False, indent=2)
        handle.write('\n')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())