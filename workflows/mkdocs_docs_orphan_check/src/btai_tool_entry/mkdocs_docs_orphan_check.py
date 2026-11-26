#!/usr/bin/env python3
'''Planning draft for mkdocs_docs_orphan_check.'''
from __future__ import annotations
import argparse
import json
import re
import sys
from pathlib import Path

DEFAULT_REPORT_NAME = 'mkdocs_orphan_report.json'
REJECT_EMPTY = 'Input file is empty or not usable'

MESSAGES = {
    'en': {
        'title': 'MkDocs docs orphan report',
        'summary_line': 'Nav paths: {nav}; docs paths: {docs}; orphan pages: {orphan}; missing nav targets: {missing}.',
        'orphan_pages': 'Docs pages not in nav',
        'missing_nav_targets': 'Nav targets missing from docs manifest',
        'none': 'None',
        'note_no_not_in_nav': 'This report does not write MkDocs not_in_nav.',
        'note_no_nav_generation': 'This report does not generate or modify nav.',
    },
    'zh': {
        'title': 'MkDocs docs 孤兒頁面報告',
        'summary_line': 'Nav 路徑：{nav}；docs 路徑：{docs}；孤兒頁面：{orphan}；nav 缺檔：{missing}。',
        'orphan_pages': '未出現在 nav 的 docs 頁面',
        'missing_nav_targets': 'nav 指向但 docs manifest 缺少的檔案',
        'none': '無',
        'note_no_not_in_nav': '本報告不寫入 MkDocs not_in_nav。',
        'note_no_nav_generation': '本報告不自動生成或修改 nav。',
    },
}

def parse_args():
    parser = argparse.ArgumentParser(description='Compare MkDocs nav tree and docs manifest.')
    parser.add_argument('--input', type=Path, default=None, help='Case directory or nav tree JSON file.')
    parser.add_argument('--nav-tree', type=Path, default=None)
    parser.add_argument('--docs-manifest', type=Path, default=None)
    parser.add_argument('--output-dir', default=Path.cwd(), type=Path)
    parser.add_argument('--report-name', default=DEFAULT_REPORT_NAME)
    parser.add_argument('--lang', default='auto')
    parser.add_argument('--markdown-summary', action='store_true')
    return parser.parse_args()


def resolve_args_paths(args):
    if args.input is not None:
        inp = Path(args.input)
        if inp.is_dir():
            base = inp
        else:
            base = inp.parent
        nav = args.nav_tree or (base / 'mkdocs_nav_tree.json')
        docs = args.docs_manifest or (base / 'docs_manifest.json')
        return nav, docs
    if args.nav_tree is None or args.docs_manifest is None:
        raise SystemExit('Need --input or both --nav-tree and --docs-manifest.')
    return Path(args.nav_tree), Path(args.docs_manifest)


def write_reject(output_dir: Path, error: str = REJECT_EMPTY) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    body = {'error': error, 'ok': False}
    (output_dir / 'reject.json').write_text(
        json.dumps(body, ensure_ascii=False, indent=2, sort_keys=True) + '\n',
        encoding='utf-8',
    )


def input_file_unusable(path: Path) -> bool:
    if not path.is_file():
        return True
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    return not raw.strip()


def load_json(path):
    return json.loads(path.read_text(encoding='utf-8'))

def normalize_path(value):
    if value is None:
        return None
    text = str(value).strip().replace(chr(92), '/')
    text = re.sub(r'^[.]/', '', text)
    text = re.sub(r'^docs/', '', text)
    text = re.sub(r'/+', '/', text)
    return text or None

def collect_strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for item in value.values():
            yield from collect_strings(item)
    elif isinstance(value, list):
        for item in value:
            yield from collect_strings(item)

def extract_nav_paths(nav_tree):
    paths = set()

    def walk(node):
        if isinstance(node, str):
            normalized = normalize_path(node)
            if normalized:
                paths.add(normalized)
        elif isinstance(node, dict):
            for value in node.values():
                if isinstance(value, str):
                    normalized = normalize_path(value)
                    if normalized:
                        paths.add(normalized)
                else:
                    walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(nav_tree)
    return paths

def extract_docs_paths(docs_manifest):
    paths = set()

    def add(value):
        normalized = normalize_path(value)
        if normalized:
            paths.add(normalized)

    if isinstance(docs_manifest, dict):
        for key in ('files', 'docs', 'pages', 'entries', 'items'):
            if key in docs_manifest:
                return extract_docs_paths(docs_manifest[key])
        for key, value in docs_manifest.items():
            if isinstance(key, str) and ('/' in key or key.endswith('.md')):
                add(key)
            if isinstance(value, str):
                add(value)
            elif isinstance(value, dict):
                for field in ('path', 'file', 'source', 'src', 'name'):
                    if field in value:
                        add(value[field])
    elif isinstance(docs_manifest, list):
        for item in docs_manifest:
            if isinstance(item, str):
                add(item)
            elif isinstance(item, dict):
                for field in ('path', 'file', 'source', 'src', 'name'):
                    if field in item:
                        add(item[field])
    return paths

def detect_language(text, requested='auto'):
    if requested and requested != 'auto':
        return requested
    cjk = 0
    latin = 0
    for ch in text:
        code = ord(ch)
        if 0x4e00 <= code <= 0x9fff:
            cjk += 1
        elif ('A' <= ch <= 'Z') or ('a' <= ch <= 'z'):
            latin += 1
    if cjk > 0 and cjk >= latin * 0.2:
        return 'zh'
    return 'en'

def message(lang, key, **kwargs):
    table = MESSAGES.get(lang, MESSAGES['en'])
    template = table.get(key, MESSAGES['en'].get(key, key))
    return template.format(**kwargs)

def render_markdown(report, lang):
    lines = []
    lines.append('# ' + message(lang, 'title'))
    lines.append('')
    lines.append(message(
        lang,
        'summary_line',
        nav=report['summary']['nav_paths_count'],
        docs=report['summary']['docs_paths_count'],
        orphan=report['summary']['orphan_pages_count'],
        missing=report['summary']['missing_nav_targets_count'],
    ))
    lines.append('')
    lines.append('## ' + message(lang, 'orphan_pages'))
    if report['orphan_pages']:
        for path in report['orphan_pages']:
            lines.append('- `' + path + '`')
    else:
        lines.append('- ' + message(lang, 'none'))
    lines.append('')
    lines.append('## ' + message(lang, 'missing_nav_targets'))
    if report['missing_nav_targets']:
        for path in report['missing_nav_targets']:
            lines.append('- `' + path + '`')
    else:
        lines.append('- ' + message(lang, 'none'))
    lines.append('')
    lines.append(message(lang, 'note_no_not_in_nav'))
    lines.append(message(lang, 'note_no_nav_generation'))
    return chr(10).join(lines) + chr(10)

def main() -> int:
    args = parse_args()
    if args.input is not None:
        inp = Path(args.input)
        if inp.is_file() and input_file_unusable(inp):
            write_reject(args.output_dir)
            print(f'rejected: {REJECT_EMPTY}', file=sys.stderr)
            return 2
    nav_path, docs_path = resolve_args_paths(args)
    nav_tree = load_json(nav_path)
    docs_manifest = load_json(docs_path)
    nav_paths = extract_nav_paths(nav_tree)
    docs_paths = extract_docs_paths(docs_manifest)
    orphan_pages = sorted(docs_paths - nav_paths)
    missing_nav_targets = sorted(nav_paths - docs_paths)
    all_text = ' '.join(list(collect_strings(nav_tree)) + list(collect_strings(docs_manifest)))
    lang = detect_language(all_text, args.lang)
    report = {
        'workflow_id': 'mkdocs_docs_orphan_check',
        'language': lang,
        'summary': {
            'nav_paths_count': len(nav_paths),
            'docs_paths_count': len(docs_paths),
            'orphan_pages_count': len(orphan_pages),
            'missing_nav_targets_count': len(missing_nav_targets),
        },
        'orphan_pages': orphan_pages,
        'missing_nav_targets': missing_nav_targets,
        'notes': [
            message(lang, 'note_no_not_in_nav'),
            message(lang, 'note_no_nav_generation'),
        ],
    }
    args.output_dir.mkdir(parents=True, exist_ok=True)
    report_path = args.output_dir / args.report_name
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + chr(10), encoding='utf-8')
    if args.markdown_summary:
        markdown_path = args.output_dir / 'mkdocs_orphan_report.md'
        markdown_path.write_text(render_markdown(report, lang), encoding='utf-8')
    print(str(report_path))
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
