#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import re
from datetime import datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from typing import Any

REQUIRED_LABELS = [
    'Verification ID',
    'Candidate',
    'Assessor',
    'Date',
    'Standard',
    'Result',
    'Score',
    'Valid until',
]

LABEL_PATTERNS = [
    ('Verification ID', re.compile(r'^\s*Verification\s*ID\s*:\s*(?P<value>.+?)\s*$', re.I)),
    ('Candidate', re.compile(r'^\s*Candidate\s*:\s*(?P<value>.+?)\s*$', re.I)),
    ('Assessor', re.compile(r'^\s*Assessor\s*:\s*(?P<value>.+?)\s*$', re.I)),
    ('Date', re.compile(r'^\s*Date\s*:\s*(?P<value>.+?)\s*$', re.I)),
    ('Standard', re.compile(r'^\s*Standard\s*:\s*(?P<value>.+?)\s*$', re.I)),
    ('Result', re.compile(r'^\s*Result\s*:\s*(?P<value>.+?)\s*$', re.I)),
    ('Score', re.compile(r'^\s*Score\s*:\s*(?P<value>.+?)\s*$', re.I)),
    ('Valid until', re.compile(r'^\s*Valid\s+until\s*:\s*(?P<value>.+?)\s*$', re.I)),
    ('Notes', re.compile(r'^\s*Notes\s*:\s*(?P<value>.*?)\s*$', re.I)),
]

DATE_FORMATS = ['%Y-%m-%d', '%Y/%m/%d', '%d/%m/%Y', '%d-%m-%Y', '%d %B %Y', '%d %b %Y']
NAME_ID_RE = re.compile(r'^\s*(?P<name>.*?)\s*\(\s*(?P<id>[^()]+?)\s*\)\s*$')
SCORE_RE = re.compile(r'^\s*(?P<earned>\d+(?:\.\d+)?)\s*/\s*(?P<total>\d+(?:\.\d+)?)\s*$')

def decimal_to_number(value: Decimal) -> int | float:
    if value == value.to_integral_value():
        return int(value)
    return float(value)

def parse_capture(text: str) -> dict[str, str]:
    fields: dict[str, str] = {}
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith('#'):
            continue
        for label, pattern in LABEL_PATTERNS:
            match = pattern.match(line)
            if match:
                fields[label] = match.group('value').strip()
                break
    return fields

def parse_date(value: str) -> str:
    value = value.strip()
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(value, fmt).date().isoformat()
        except ValueError:
            continue
    raise ValueError(f'unparsable date: {value!r}')

def split_name_id(value: str) -> tuple[str, str]:
    match = NAME_ID_RE.match(value)
    if not match:
        raise ValueError(f'Candidate must be Full Name (ID), got {value!r}')
    return match.group('name').strip(), match.group('id').strip()

def normalize_result(value: str) -> str:
    tok = value.strip().lower()
    if tok in {'pass', 'passed'}:
        return 'pass'
    if tok in {'fail', 'failed'}:
        return 'fail'
    raise ValueError(f'Result must be pass or fail, got {value!r}')

def parse_score(value: str) -> dict[str, Any]:
    match = SCORE_RE.match(value)
    if not match:
        raise ValueError(f'Score must be earned/total, got {value!r}')
    earned = Decimal(match.group('earned'))
    total = Decimal(match.group('total'))
    if total == 0:
        raise ValueError('Score total must be non-zero')
    percent = (earned / total * Decimal(100)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    return {
        'earned': decimal_to_number(earned),
        'total': decimal_to_number(total),
        'percent': float(percent),
    }

def validate_required(fields: dict[str, str]) -> list[str]:
    errors: list[str] = []
    for label in REQUIRED_LABELS:
        if label not in fields or not fields[label].strip():
            errors.append(f'missing required label: {label}')
    if errors:
        return errors

    checks = {
        'Date': parse_date,
        'Result': normalize_result,
        'Score': parse_score,
        'Valid until': parse_date,
    }
    for label, checker in checks.items():
        try:
            checker(fields[label])
        except (ValueError, InvalidOperation) as exc:
            errors.append(f'unparsable {label}: {exc}')

    try:
        split_name_id(fields['Candidate'])
    except ValueError as exc:
        errors.append(f'unparsable Candidate: {exc}')
    return errors

def normalize_record(fields: dict[str, str]) -> dict[str, Any]:
    name, candidate_id = split_name_id(fields['Candidate'])
    return {
        'ok': True,
        'verification_id': fields['Verification ID'].strip(),
        'candidate': {
            'name': name,
            'id': candidate_id,
        },
        'assessor': fields['Assessor'].strip(),
        'date': parse_date(fields['Date']),
        'standard': fields['Standard'].strip(),
        'result': normalize_result(fields['Result']),
        'score': parse_score(fields['Score']),
        'valid_until': parse_date(fields['Valid until']),
        'notes': fields.get('Notes', '').strip() or None,
    }

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='Normalize a simpleenglish STE verification record.')
    parser.add_argument('--capture', default='capture.txt', help='Path to capture text file.')
    parser.add_argument('--outdir', default='.', help='Output directory.')
    args = parser.parse_args(argv)

    capture_path = Path(args.capture)
    outdir = Path(args.outdir)
    outdir.mkdir(parents=True, exist_ok=True)

    text = capture_path.read_text(encoding='utf-8')
    fields = parse_capture(text)
    errors = validate_required(fields)

    result_path = outdir / 'result.json'
    reject_path = outdir / 'reject.json'

    if errors:
        if result_path.exists():
            result_path.unlink()
        reject = {
            'ok': False,
            'error': '; '.join(errors),
            'missing_or_unparsable': errors,
        }
        reject_path.write_text(json.dumps(reject, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        return 0

    record = normalize_record(fields)
    result_path.write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
