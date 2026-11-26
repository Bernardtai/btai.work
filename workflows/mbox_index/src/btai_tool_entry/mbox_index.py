#!/usr/bin/env python3
'''mbox_index planning draft.

Reads only mbox headers (From/Date/Subject) separated by mbox From lines.
Does not summarize or emit message bodies.
'''
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from email.utils import parsedate_to_datetime
from io import StringIO
from pathlib import Path
from typing import Any

SCHEMA = 'mbox_index/1'
REJECT_MALFORMED_CSV = 'CSV input is malformed'
REJECT_EMPTY = 'Input file is empty or not usable'
REJECT_NOT_MBOX = 'Input is not an mbox archive'
_ENVELOPE_RE = re.compile(r'^From (\S+) (.+)$')


def parse_mbox_messages(path: Path) -> list[dict[str, str | None]]:
    messages: list[dict[str, str | None]] = []
    envelope_from: str | None = None
    envelope_date_raw: str | None = None
    header_lines: list[str] = []
    in_headers = False

    def flush() -> None:
        nonlocal envelope_from, envelope_date_raw, header_lines, in_headers
        if envelope_from is None and not header_lines:
            return
        messages.append(build_message(envelope_from, envelope_date_raw, header_lines))
        envelope_from = None
        envelope_date_raw = None
        header_lines = []
        in_headers = False

    with path.open('r', encoding='utf-8', errors='replace') as fh:
        for line in fh:
            if line.startswith('From '):
                flush()
                m = _ENVELOPE_RE.match(line.rstrip('\n'))
                if m:
                    envelope_from = m.group(1)
                    envelope_date_raw = m.group(2).strip()
                else:
                    envelope_from = line[5:].strip() or None
                    envelope_date_raw = None
                in_headers = True
                continue

            if envelope_from is None or not in_headers:
                continue

            if line.strip() == '':
                in_headers = False
                continue

            header_lines.append(line.rstrip('\n'))

    flush()
    return messages


def parse_headers(lines: list[str]) -> dict[str, str]:
    headers: dict[str, str] = {}
    last_key: str | None = None

    for line in lines:
        if line[:1].isspace() and last_key:
            headers[last_key] = headers.get(last_key, '') + ' ' + line.strip()
            continue

        if ':' in line:
            key, value = line.split(':', 1)
            last_key = key.strip().lower()
            headers[last_key] = value.strip()
        else:
            last_key = None

    return headers


def normalize_date(raw: str | None) -> str | None:
    if not raw:
        return None

    try:
        return parsedate_to_datetime(raw).isoformat()
    except (TypeError, ValueError, IndexError, OSError):
        return raw


def build_message(
    envelope_from: str | None,
    envelope_date_raw: str | None,
    header_lines: list[str],
) -> dict[str, str | None]:
    headers = parse_headers(header_lines)
    from_value = headers.get('from') or envelope_from
    date_value = normalize_date(headers.get('date') or envelope_date_raw)
    subject_value = headers.get('subject')
    return {'from': from_value, 'date': date_value, 'subject': subject_value}


def build_index(mbox_path: Path) -> dict[str, Any]:
    return {
        'schema': SCHEMA,
        'messages': parse_mbox_messages(mbox_path),
    }


def _has_mbox_envelope(text: str) -> bool:
    return any(line.startswith('From ') for line in text.splitlines())


def _first_nonempty_line(text: str) -> str:
    for line in text.splitlines():
        stripped = line.strip()
        if stripped:
            return stripped
    return ''


def _looks_like_csv(text: str, path: Path) -> bool:
    if path.suffix.lower() == '.csv':
        return True
    first = _first_nonempty_line(text)
    if not first or first.startswith('From '):
        return False
    return ',' in first


def _validate_csv_rows(text: str) -> None:
    try:
        rows = list(csv.reader(StringIO(text)))
    except csv.Error as exc:
        raise ValueError(REJECT_MALFORMED_CSV) from exc
    if not rows:
        raise ValueError(REJECT_MALFORMED_CSV)
    ncol = len(rows[0])
    if ncol == 0:
        raise ValueError(REJECT_MALFORMED_CSV)
    for row in rows:
        if len(row) != ncol:
            raise ValueError(REJECT_MALFORMED_CSV)


def validate_mbox_input(path: Path) -> None:
    if not path.is_file():
        raise ValueError(REJECT_EMPTY)
    try:
        text = path.read_text(encoding='utf-8-sig', errors='replace')
    except OSError as exc:
        raise ValueError(str(exc)) from exc
    if not text.strip():
        raise ValueError(REJECT_EMPTY)
    if _has_mbox_envelope(text):
        return
    if _looks_like_csv(text, path):
        _validate_csv_rows(text)
        raise ValueError(REJECT_NOT_MBOX)
    raise ValueError(REJECT_NOT_MBOX)


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / 'reject.json'
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(
            json.dumps({'error': message, 'ok': False}, ensure_ascii=False, indent=2, sort_keys=True) + '\n',
            encoding='utf-8',
        )


def contains_cjk(text: str) -> bool:
    return any(ord('一') <= ord(ch) <= ord('鿿') for ch in text)


def infer_language(user_language: str | None, index: dict[str, Any]) -> str:
    if user_language:
        return user_language

    sample = ' '.join(
        ((rec.get('subject') or '') + ' ' + (rec.get('from') or ''))
        for rec in index['messages'][:20]
    )
    if contains_cjk(sample):
        return 'zh-Hant'
    return 'en'


def labels_for(lang: str) -> dict[str, str]:
    if lang.lower().startswith('zh'):
        return {
            'title': 'mbox 索引',
            'source': '來源',
            'count': '郵件數',
            'records': '索引',
            'from': '寄件者',
            'date': '日期',
            'subject': '主旨',
        }
    return {
        'title': 'mbox index',
        'source': 'Source',
        'count': 'Messages',
        'records': 'Index',
        'from': 'From',
        'date': 'Date',
        'subject': 'Subject',
    }


def render_markdown(index: dict[str, Any], mbox_path: Path, lang: str) -> str:
    labels = labels_for(lang)
    messages = index['messages']
    lines: list[str] = []
    lines.append('# ' + labels['title'])
    lines.append('')
    lines.append('- ' + labels['source'] + ': `' + str(mbox_path) + '`')
    lines.append('- ' + labels['count'] + ': ' + str(len(messages)))
    lines.append('')
    lines.append('## ' + labels['records'])
    lines.append('')
    lines.append(
        '| # | ' + labels['from'] + ' | ' + labels['date'] + ' | ' + labels['subject'] + ' |'
    )
    lines.append('|---:|---|---|---|')
    for idx, rec in enumerate(messages, start=1):
        lines.append(
            '| ' + str(idx) + ' | ' + str(rec.get('from') or '') +
            ' | ' + str(rec.get('date') or '') + ' | ' + str(rec.get('subject') or '') + ' |'
        )
    lines.append('')
    return '\n'.join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description='Build an mbox index from From/Date/Subject headers only.')
    parser.add_argument('mbox', type=Path, help='Path to mail.mbox')
    parser.add_argument('--output-dir', type=Path, default=Path('out'), help='Output directory')
    parser.add_argument('--user-language', default=None, help='User language tag, e.g. zh-Hant or en')
    args = parser.parse_args()

    try:
        validate_mbox_input(args.mbox)
    except ValueError as exc:
        write_reject(args.output_dir, str(exc))
        print(f'rejected: {exc}', file=sys.stderr)
        return 2

    index = build_index(args.mbox)
    if not index['messages']:
        write_reject(args.output_dir, REJECT_EMPTY)
        print(f'rejected: {REJECT_EMPTY}', file=sys.stderr)
        return 2

    lang = infer_language(args.user_language, index)
    args.output_dir.mkdir(parents=True, exist_ok=True)

    json_path = args.output_dir / 'mbox_index.json'
    md_path = args.output_dir / 'index.md'

    json_path.write_text(json.dumps(index, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    md_path.write_text(render_markdown(index, args.mbox, lang), encoding='utf-8')

    print(f'wrote {md_path}')
    print(f'wrote {json_path}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())