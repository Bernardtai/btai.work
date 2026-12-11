#!/usr/bin/env python3
'''pixelfx workflow draft: normalize one captured pixel-effects toolkit verification note to canonical JSON.'''

import argparse
import json
import re
import sys
from pathlib import Path

SCHEMA_VERSION = '1.0'

HEADER_FIELDS = ('toolkit', 'version', 'run_id', 'date')

HEADER_KEYS = {
    'toolkit': 'toolkit',
    'version': 'version',
    'run_id': 'run_id',
    'runid': 'run_id',
    'run id': 'run_id',
    'date': 'date',
}

STATUS_VALUES = {'pass', 'fail', 'skip', 'warn', 'blocked', 'ok', 'error'}

CHECKLIST_SECTION_MARKERS = {'checklist', 'effects', 'verification'}
TABLE_STATUS_HEADER_ALIASES = {'status', 'result', 'state'}

HEADING_PREFIX_RE = re.compile(r'^#{1,6}\s*')
BULLET_PREFIX_RE = re.compile(r'^[-*+]\s+')
ORDERED_PREFIX_RE = re.compile(r'^\d+[.)]\s+')
CHECKBOX_PREFIX_RE = re.compile(r'^\[(?:[xX\u2713 ])\]\s*')
SEPARATOR_CELL_RE = re.compile(r'^:?-+:?$')
BOLD_STAR_RE = re.compile(r'\*\*(.+?)\*\*')
BOLD_UNDERSCORE_RE = re.compile(r'__(.+?)__')
ITALIC_STAR_RE = re.compile(r'(?<![\w*])\*(.+?)\*(?![\w*])')
ITALIC_UNDERSCORE_RE = re.compile(r'(?<![\w_])_(.+?)_(?![\w_])')
ITEM_RE = re.compile(r'^(.+?)\s*[:=-]\s*(\w+)\s*$')


def load_capture(path: Path) -> str:
    text = path.read_text(encoding='utf-8')
    if not text.strip():
        raise ValueError('empty_capture')
    return text


def classify_note(text: str) -> bool:
    lowered = text.lower()
    markers = ['pixelfx', 'pixel-effects', 'pixel effects', 'verification note']
    return any(marker in lowered for marker in markers)


def clean_inline(text: str) -> str:
    '''Strip markdown emphasis, code ticks, and stray wrappers from an inline span.'''
    value = text.strip().replace('`', '')
    value = BOLD_STAR_RE.sub(r'\1', value)
    value = BOLD_UNDERSCORE_RE.sub(r'\1', value)
    value = ITALIC_STAR_RE.sub(r'\1', value)
    value = ITALIC_UNDERSCORE_RE.sub(r'\1', value)
    return value.strip()


def clean_leading(text: str) -> str:
    '''Strip markdown heading, list, and checkbox prefixes from a line.'''
    value = text.strip()
    for _ in range(4):
        updated = HEADING_PREFIX_RE.sub('', value, count=1).strip()
        updated = BULLET_PREFIX_RE.sub('', updated, count=1).strip()
        updated = ORDERED_PREFIX_RE.sub('', updated, count=1).strip()
        updated = CHECKBOX_PREFIX_RE.sub('', updated, count=1).strip()
        if updated == value:
            break
        value = updated
    return value


def normalize_key(raw: str) -> str:
    key = clean_leading(clean_inline(raw))
    key = key.rstrip(':').strip().lower()
    key = key.replace('-', '_').replace(' ', '_')
    key = re.sub(r'[^a-z0-9_]', '', key)
    return HEADER_KEYS.get(key, key)


def split_table_row(line: str) -> list:
    inner = line.strip()
    if inner.startswith('|'):
        inner = inner[1:]
    if inner.endswith('|'):
        inner = inner[:-1]
    return [clean_inline(cell) for cell in inner.split('|')]


def is_separator_row(cells: list) -> bool:
    return bool(cells) and all(SEPARATOR_CELL_RE.match(cell.strip()) for cell in cells)


def extract_header(text: str) -> dict:
    '''Collect toolkit/version/run_id/date from key:value lines and key/value tables.'''
    header = {}
    table_keys = None
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith('|'):
            cells = split_table_row(line)
            if is_separator_row(cells):
                continue
            keys = [normalize_key(cell) for cell in cells]
            hits = [key for key in keys if key in HEADER_FIELDS]
            if len(hits) >= 2:
                table_keys = keys
                continue
            if table_keys:
                for index, key in enumerate(table_keys):
                    if key in HEADER_FIELDS and index < len(cells) and cells[index]:
                        header.setdefault(key, cells[index])
                table_keys = None
                continue
            if len(cells) == 2 and keys[0] in HEADER_FIELDS and cells[1]:
                header.setdefault(keys[0], cells[1])
            continue
        table_keys = None
        if ':' not in line:
            continue
        key_raw, value_raw = line.split(':', 1)
        key = normalize_key(key_raw)
        if key in HEADER_FIELDS:
            value = clean_inline(value_raw)
            if value:
                header.setdefault(key, value)
    return header


def extract_checklist(text: str) -> list:
    '''Collect the ordered effect/status checklist from sections or markdown tables.'''
    items = []
    in_section = False
    in_table = False
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith('|'):
            cells = split_table_row(line)
            if is_separator_row(cells):
                continue
            lowered = [cell.strip().lower() for cell in cells]
            if len(lowered) == 2 and lowered[0] == 'effect' and lowered[1] in TABLE_STATUS_HEADER_ALIASES:
                in_table = True
                in_section = True
                continue
            if in_table and len(cells) == 2:
                items.append({'effect': cells[0], 'status': lowered[1]})
                continue
            if in_section and len(cells) >= 2 and lowered[-1] in STATUS_VALUES:
                items.append({'effect': clean_inline(' '.join(cells[:-1])), 'status': lowered[-1]})
            continue
        in_table = False
        cleaned = clean_leading(clean_inline(raw))
        marker = cleaned.rstrip(':').strip().lower()
        if marker in CHECKLIST_SECTION_MARKERS:
            in_section = True
            continue
        if in_section:
            match = ITEM_RE.match(cleaned)
            if match:
                items.append({'effect': match.group(1).strip(), 'status': match.group(2).lower()})
    return items


def validate_canonical(header: dict, checklist: list) -> list:
    errors = []
    for key in HEADER_FIELDS:
        if not header.get(key):
            errors.append(f'missing_header:{key}')
    if not checklist:
        errors.append('missing_checklist')
    for index, item in enumerate(checklist):
        if not item.get('effect'):
            errors.append(f'checklist[{index}].effect:missing')
        status = item.get('status', '')
        if status not in STATUS_VALUES:
            errors.append(f'checklist[{index}].status:invalid:{status}')
    return errors


def build_result(text: str, source_name: str = '') -> dict:
    header = extract_header(text)
    checklist = extract_checklist(text)
    errors = validate_canonical(header, checklist)
    if errors:
        return {'ok': False, 'error': errors}
    payload = {
        'ok': True,
        'schema_version': SCHEMA_VERSION,
        'toolkit': header['toolkit'],
        'version': header['version'],
        'run_id': header['run_id'],
        'date': header['date'],
        'checklist': checklist,
    }
    if source_name:
        payload['source'] = source_name
    return payload


def ensure_parent(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)


def write_json(path: Path, payload: dict) -> None:
    ensure_parent(path)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding='utf-8')


def emit(path: Path, payload: dict) -> int:
    try:
        write_json(path, payload)
    except Exception as exc:
        failure = {'ok': False, 'error': [f'write_error:{type(exc).__name__}']}
        print(json.dumps(failure, ensure_ascii=False))
        return 1
    print(json.dumps(payload, ensure_ascii=False))
    return 0


def run_workflow(args) -> int:
    try:
        text = load_capture(args.input)
    except UnicodeDecodeError:
        return emit(args.reject, {'ok': False, 'error': ['read_error:UnicodeDecodeError']})
    except ValueError as exc:
        message = str(exc) or 'empty_capture'
        return emit(args.reject, {'ok': False, 'error': [message]})
    except OSError as exc:
        return emit(args.reject, {'ok': False, 'error': [f'read_error:{type(exc).__name__}']})

    if not classify_note(text):
        return emit(args.reject, {'ok': False, 'error': ['out_of_scope:not_a_toolkit_verification_note']})

    try:
        result = build_result(text, source_name=args.input.name)
    except Exception as exc:
        return emit(args.reject, {'ok': False, 'error': [f'internal_error:{type(exc).__name__}']})

    if result.get('ok'):
        return emit(args.output, result)
    return emit(args.reject, result)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='Normalize one pixelfx verification note.')
    parser.add_argument('input', type=Path, help='Path to the single note file.')
    parser.add_argument('--output', type=Path, default=Path('result.json'), help='Success output path.')
    parser.add_argument('--reject', type=Path, default=Path('reject.json'), help='Failure output path.')
    args = parser.parse_args(argv)
    return run_workflow(args)


if __name__ == '__main__':
    sys.exit(main())
