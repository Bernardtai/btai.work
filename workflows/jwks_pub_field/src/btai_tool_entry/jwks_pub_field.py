#!/usr/bin/env python3
'''jwks_pub_field: extract one public JWK field from a single JWKS input file.'''
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

ALLOWED_FIELDS = ('kid', 'kty', 'alg', 'crv')
DEFAULT_FIELD = 'kid'
PRIVATE_JWK_KEYS = {'d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k'}
REJECT_KEYS_INVALID = "Field 'keys' has an invalid type or value"

MESSAGES = {
    'en': {
        'error': 'error: {detail}',
        'ok': 'wrote {path}',
    },
    'zh': {
        'error': '錯誤：{detail}',
        'ok': '已寫出 {path}',
    },
}


def _find_fenced_json(text: str) -> Optional[str]:
    marker = '```'
    start = text.find(marker)
    while start != -1:
        end = text.find(marker, start + 3)
        if end == -1:
            break
        block = text[start + 3:end].strip()
        if block.lower().startswith('json'):
            block = block[4:].lstrip()
        if block.startswith('{') or block.startswith('['):
            return block
        start = text.find(marker, end + 3)
    return None


def _find_json_candidate(text: str) -> Optional[str]:
    starts = [i for i in (text.find('{'), text.find('[')) if i != -1]
    if not starts:
        return None
    start = min(starts)
    open_ch = text[start]
    close_ch = '}' if open_ch == '{' else ']'
    depth = 0
    in_str = False
    escape = False
    quote = chr(34)
    backslash = chr(92)
    for i in range(start, len(text)):
        ch = text[i]
        if in_str:
            if escape:
                escape = False
            elif ch == backslash:
                escape = True
            elif ch == quote:
                in_str = False
        else:
            if ch == quote:
                in_str = True
            elif ch == open_ch:
                depth += 1
            elif ch == close_ch:
                depth -= 1
                if depth == 0:
                    return text[start:i + 1]
    return None


def load_input(path: str) -> str:
    p = Path(path)
    if not p.exists() or not p.is_file():
        raise ValueError('input must be a single existing file')
    return p.read_text(encoding='utf-8')


def parse_json_document(text: str) -> Any:
    candidates: List[str] = [text.strip()]
    fenced = _find_fenced_json(text)
    if fenced:
        candidates.append(fenced)
    candidate = _find_json_candidate(text)
    if candidate:
        candidates.append(candidate)
    last_error: Optional[Exception] = None
    for item in candidates:
        if not item:
            continue
        try:
            return json.loads(item)
        except Exception as exc:
            last_error = exc
    raise ValueError('input does not contain valid JSON: ' + str(last_error))


def write_reject_json(path: Path, error: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps({'error': error, 'ok': False}, ensure_ascii=False, indent=2, sort_keys=True) + '\n'
    path.write_text(payload, encoding='utf-8')


def normalize_keys(data: Any) -> List[Dict[str, Any]]:
    if isinstance(data, dict) and 'keys' in data:
        keys_raw = data['keys']
        if not isinstance(keys_raw, list):
            raise ValueError(REJECT_KEYS_INVALID)
        keys = keys_raw
    elif isinstance(data, list):
        keys = data
    elif isinstance(data, dict):
        keys = [data]
    else:
        raise ValueError('JWKS must be an object, an array, or an object with keys array')
    result: List[Dict[str, Any]] = []
    for key in keys:
        if not isinstance(key, dict):
            raise ValueError('each JWK must be an object')
        result.append(key)
    if not result:
        raise ValueError('JWKS contains no keys')
    return result


def build_result(keys: List[Dict[str, Any]], field: str) -> Dict[str, Any]:
    values: List[Any] = []
    entries: List[Dict[str, Any]] = []
    for index, key in enumerate(keys):
        present = field in key
        value = key.get(field) if present else None
        values.append(value)
        entries.append({'index': index, 'value': value, 'present': present})
    return {'field': field, 'count': len(keys), 'values': values, 'entries': entries}


def resolve_output(output_path: Optional[str], output_dir: Optional[str]) -> Path:
    if bool(output_path) == bool(output_dir):
        raise ValueError('provide exactly one of --output or --output-dir')
    if output_path:
        return Path(output_path)
    return Path(output_dir) / 'result.json'


def detect_language(explicit: Optional[str], text: str) -> str:
    if explicit:
        return explicit.split('-')[0].lower()
    env = os.environ.get('LC_ALL') or os.environ.get('LC_MESSAGES') or os.environ.get('LANG') or ''
    base = env.split('.')[0].split('_')[0].lower()
    if base and base not in ('c', 'posix'):
        return base
    for ch in text:
        code = ord(ch)
        if 0x3400 <= code <= 0x9fff:
            return 'zh'
    return 'en'


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description='Extract one public JWK field from a single JWKS file.')
    parser.add_argument('--input', required=True, dest='input_path')
    parser.add_argument(
        '--field',
        default=DEFAULT_FIELD,
        choices=ALLOWED_FIELDS,
        help=f'public JWK field to extract (default: {DEFAULT_FIELD})',
    )
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--output', dest='output_path')
    group.add_argument('--output-dir', dest='output_dir')
    parser.add_argument('--compact', action='store_true', help='write compact JSON')
    parser.add_argument('--lang', help='user language override, for messages')
    args = parser.parse_args(argv)
    try:
        out_path = resolve_output(args.output_path, args.output_dir)
    except ValueError as exc:
        lang = detect_language(getattr(args, 'lang', None), '')
        msg = MESSAGES.get(lang, MESSAGES['en']).get('error', 'error: {detail}')
        print(msg.format(detail=exc), file=sys.stderr)
        return 1
    reject_path = out_path.parent / 'reject.json'
    text = ''
    try:
        text = load_input(args.input_path)
        data = parse_json_document(text)
        keys = normalize_keys(data)
        result = build_result(keys, args.field)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        indent = None if args.compact else 2
        payload = json.dumps(result, ensure_ascii=False, indent=indent) + chr(10)
        out_path.write_text(payload, encoding='utf-8')
        input_path = Path(args.input_path)
        input_sidecar = out_path.parent / input_path.name
        if input_path.is_file() and input_path.resolve() != input_sidecar.resolve():
            shutil.copy2(input_path, input_sidecar)
        lang = detect_language(args.lang, text)
        msg = MESSAGES.get(lang, MESSAGES['en']).get('ok', 'wrote {path}')
        print(msg.format(path=out_path), file=sys.stderr)
        return 0
    except ValueError as exc:
        write_reject_json(reject_path, str(exc))
        lang = detect_language(getattr(args, 'lang', None), text)
        msg = MESSAGES.get(lang, MESSAGES['en']).get('error', 'error: {detail}')
        print(msg.format(detail=exc), file=sys.stderr)
        return 0
    except Exception as exc:
        lang = detect_language(getattr(args, 'lang', None), '')
        msg = MESSAGES.get(lang, MESSAGES['en']).get('error', 'error: {detail}')
        print(msg.format(detail=exc), file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
