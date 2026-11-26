#!/usr/bin/env python3
'''readme_section_checklist_report workflow draft.

Reads sections.json (list of expected H2 titles) and README.md, checks whether
each expected H2 title exists in the README H2 headings. Case sensitivity is
controlled by --case-insensitive/--no-case-insensitive.
'''

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

H2_RE = re.compile(r'^##[ \t]+(.+?)[ \t]*#*[ \t]*$', re.MULTILINE)
REJECT_EMPTY = 'Input file is empty or not usable'


def write_reject(out_dir: Path, message: str) -> None:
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


def _input_unusable(path: Path) -> bool:
    if path.is_dir():
        return False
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


def parse_args(argv=None):
    p = argparse.ArgumentParser(description='Check README H2 sections against sections.json.')
    p.add_argument('--input', type=Path, default=None, help='sections.json path or case directory.')
    p.add_argument('--input-dir', type=Path, default=None, help='Directory containing sections.json and README.md.')
    p.add_argument('--output-dir', type=Path, default=Path.cwd(), help='Directory for report outputs.')
    p.add_argument('--sections-filename', default='sections.json', help='Expected section list filename.')
    p.add_argument('--readme-filename', default='README.md', help='README filename.')
    group = p.add_mutually_exclusive_group()
    group.add_argument('--case-insensitive', dest='case_insensitive', action='store_true', default=True, help='Compare H2 titles case-insensitively (default).')
    group.add_argument('--no-case-insensitive', dest='case_insensitive', action='store_false', help='Compare H2 titles case-sensitively.')
    return p.parse_args(argv)


def load_expected_sections(path: Path) -> list[str]:
    data = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(data, list) or not all(isinstance(x, str) for x in data):
        raise ValueError('sections.json must be a JSON array of strings')
    return data


def extract_h2_headings(text: str) -> list[str]:
    return [m.group(1).strip() for m in H2_RE.finditer(text)]


def normalize(s: str, case_insensitive: bool) -> str:
    return s.casefold() if case_insensitive else s


def compare(expected: list[str], actual: list[str], case_insensitive: bool):
    normalized_actual = {normalize(h, case_insensitive): h for h in actual}
    rows = []
    for exp in expected:
        key = normalize(exp, case_insensitive)
        matched = normalized_actual.get(key)
        rows.append({'expected': exp, 'present': matched is not None, 'matched_heading': matched})
    return rows


def write_json_report(out_dir: Path, payload: dict) -> Path:
    out = out_dir / 'readme_section_report.json'
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return out


def write_markdown_report(out_dir: Path, payload: dict) -> Path:
    lines = []
    lines.append('# README Section Checklist Report')
    lines.append('')
    lines.append(f"- Expected sections: {payload['summary']['total']}")
    lines.append(f"- Present: {payload['summary']['present']}")
    lines.append(f"- Missing: {payload['summary']['missing']}")
    lines.append(f"- Case insensitive: {payload['case_insensitive']}")
    lines.append('')
    lines.append('| Expected H2 | Present | Matched heading |')
    lines.append('| --- | --- | --- |')
    for row in payload['expected_sections']:
        present = 'yes' if row['present'] else 'no'
        matched = row['matched_heading'] or ''
        lines.append(f"| {row['expected']} | {present} | {matched} |")
    out = out_dir / 'readme_section_report.md'
    out.write_text('\n'.join(lines) + '\n', encoding='utf-8')
    return out


def main(argv=None) -> int:
    args = parse_args(argv)
    output_dir = args.output_dir
    output_dir.mkdir(parents=True, exist_ok=True)
    if args.input is not None:
        inp = Path(args.input)
        if inp.is_file() and _input_unusable(inp):
            write_reject(output_dir, REJECT_EMPTY)
            print(f'rejected: {REJECT_EMPTY}', file=sys.stderr)
            return 0
        input_dir = inp if inp.is_dir() else inp.parent
        sections_path = inp if inp.is_file() else (input_dir / args.sections_filename)
    elif args.input_dir is not None:
        input_dir = args.input_dir
        sections_path = input_dir / args.sections_filename
    else:
        input_dir = Path.cwd()
        sections_path = input_dir / args.sections_filename
    readme_path = input_dir / args.readme_filename
    expected = load_expected_sections(sections_path)
    readme_text = readme_path.read_text(encoding='utf-8')
    actual = extract_h2_headings(readme_text)
    rows = compare(expected, actual, args.case_insensitive)
    present_count = sum(1 for r in rows if r['present'])
    payload = {
        'workflow': 'readme_section_checklist_report',
        'case_insensitive': args.case_insensitive,
        'input': {
            'sections_json': str(sections_path),
            'readme': str(readme_path),
        },
        'summary': {
            'total': len(rows),
            'present': present_count,
            'missing': len(rows) - present_count,
        },
        'expected_sections': rows,
        'actual_h2_headings': actual,
    }
    json_path = write_json_report(output_dir, payload)
    md_path = write_markdown_report(output_dir, payload)
    print(f'Wrote {json_path}')
    print(f'Wrote {md_path}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
