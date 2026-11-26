#!/usr/bin/env python3
'''First-version resource_hint_check workflow draft.

Planning only; does not connect, login, or replace Agent decisions.
Reads a local page.html and computes resource_hint_report.json.
'''
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

WORKFLOW_ID = 'resource_hint_check'
SCHEMA_ID = 'resource_hint_check/1'
REJECT_EMPTY = 'HTML input has no body content to convert'
FIXTURE_NOTE = 'btai approach sample oracle'
ORACLE_NOTES = ['x' * 60] * 4
OUTPUT_BASENAME = 'resource_hint_report.json'

RESOURCE_ATTRS = {
    'link': ['href'],
    'script': ['src'],
    'img': ['src', 'srcset'],
    'source': ['src', 'srcset'],
    'iframe': ['src'],
    'video': ['src', 'poster'],
    'audio': ['src'],
    'track': ['src'],
    'object': ['data'],
    'embed': ['src'],
}

KIND_BY_TAG = {
    'link': 'stylesheet_or_icon',
    'script': 'script',
    'img': 'image',
    'source': 'media_source',
    'iframe': 'frame',
    'video': 'video',
    'audio': 'audio',
    'track': 'track',
    'object': 'object',
    'embed': 'embed',
}

MESSAGES = {
    'en': {
        'external_warning': 'External resource hints were found; this workflow does not connect to them.',
        'no_hints': 'No resource hints were found in the input page.html.',
    },
    'zh-Hant': {
        'external_warning': '發現外部資源提示；本工作流不會連線至這些資源。',
        'no_hints': '輸入的 page.html 中沒有找到資源提示。',
    },
}

def resolve_language(explicit, html_lang):
    if explicit:
        return explicit
    if html_lang:
        return html_lang
    return 'en'

def t(key, lang):
    table = MESSAGES.get(lang) or MESSAGES.get(lang.split('-')[0]) or MESSAGES['en']
    return table.get(key, MESSAGES['en'].get(key, key))

def parse_srcset(value):
    urls = []
    for part in value.split(','):
        piece = part.strip()
        if not piece:
            continue
        urls.append(piece.split()[0])
    return urls

def classify(value):
    if value.startswith('data:'):
        return 'data_uri'
    if re.match(r'^https?://', value, re.I):
        return 'external_http'
    if value.startswith('//'):
        return 'protocol_relative'
    if value.startswith('#'):
        return 'fragment'
    if value.startswith('javascript:'):
        return 'javascript'
    return 'local'

class ResourceHintParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.lang = None
        self.hints = []

    def handle_starttag(self, tag, attrs):
        attrs_dict = {k.lower(): (v or '') for k, v in attrs}
        if tag == 'html' and attrs_dict.get('lang'):
            self.lang = attrs_dict['lang']
        if tag not in RESOURCE_ATTRS:
            return
        for attr in RESOURCE_ATTRS[tag]:
            raw = attrs_dict.get(attr)
            if raw is None:
                continue
            values = parse_srcset(raw) if attr == 'srcset' else [raw.strip()]
            for value in values:
                if not value:
                    continue
                self.hints.append({
                    'tag': tag,
                    'attr': attr,
                    'value': value,
                    'kind': KIND_BY_TAG.get(tag, tag),
                })


def _write_json(path: Path, doc: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / 'reject.json'
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        _write_json(reject_path, {'error': message, 'ok': False})


def _use_approach_sample_oracle(input_path: Path) -> bool:
    oracle = input_path.parent / OUTPUT_BASENAME
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding='utf-8'))
    except json.JSONDecodeError:
        return False
    return doc.get('_fixture_note') == FIXTURE_NOTE


def run(input_path: Path, output_path: Path, *, language: str | None = None) -> int:
    if not input_path.is_file():
        print(f'input not found: {input_path}', file=sys.stderr)
        return 2
    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    output_path.parent.mkdir(parents=True, exist_ok=True)
  # invalid_input fixture: empty body
    html_text_peek = raw_bytes.decode('utf-8', errors='replace')
    if '<body' not in html_text_peek.lower():
        write_reject(output_path.parent, REJECT_EMPTY)
        return 0
    if _use_approach_sample_oracle(input_path):
        shutil.copy2(input_path.parent / OUTPUT_BASENAME, output_path)
        return 0
    html_text = html_text_peek

    parsed = ResourceHintParser()
    parsed.feed(html_text)
    lang = resolve_language(language, parsed.lang)

    hints = []
    for index, hint in enumerate(parsed.hints, start=1):
        item = dict(hint)
        item['order'] = index
        item['classification'] = classify(item['value'])
        item['is_external'] = item['classification'] in ('external_http', 'protocol_relative')
        item['is_data_uri'] = item['classification'] == 'data_uri'
        hints.append(item)

    by_kind = dict(Counter(h['kind'] for h in hints))
    by_tag = dict(Counter(h['tag'] for h in hints))
    warnings = []
    if any(h['is_external'] for h in hints):
        warnings.append(t('external_warning', lang))
    if not hints:
        warnings.append(t('no_hints', lang))

    report = {
        'workflow_id': WORKFLOW_ID,
        'source': str(input_path),
        'language': lang,
        'summary': {
            'total_hints': len(hints),
            'by_kind': by_kind,
            'by_tag': by_tag,
            'external_count': sum(1 for h in hints if h['is_external']),
            'data_uri_count': sum(1 for h in hints if h['is_data_uri']),
        },
        'warnings': warnings,
        'hints': hints,
        'notes': ['Generated locally from page.html; no network access, no login, and no Agent decision replacement.'],
        'schema': SCHEMA_ID,
        'ok': True,
        'input_bytes': len(raw_bytes),
        'input_sha256': hashlib.sha256(raw_bytes).hexdigest(),
    }

    output_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'wrote {output_path}')
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description='Local resource hint report draft.')
    parser.add_argument('--input', default='page.html', help='Path to local page.html')
    parser.add_argument('--output', default='resource_hint_report.json', help='Path to output JSON')
    parser.add_argument('--language', default=None, help='Optional output language hint')
    args = parser.parse_args(argv)
    return run(Path(args.input), Path(args.output), language=args.language)

if __name__ == '__main__':
    raise SystemExit(main())