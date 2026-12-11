#!/usr/bin/env python3
import argparse
import json
from pathlib import Path

PATTERNS = {
    'sphinx_include': '.. include::',
    'sphinx_literalinclude': '.. literalinclude::',
    'mkdocs_snippet': '--8<--',
    'jinja_include': '{% include',
    'md_include': '!INCLUDE',
}

I18N = {
    'en': {
        'title': 'Single-source include inventory',
        'counts': 'Include syntax counts',
        'details': 'Detected references',
        'summary': '{total} include-like references found across {files} string values.',
        'no_matches': 'No include syntax matched the known writethedocs-style patterns.',
    },
    'zh': {
        'title': '單一來源 include 盤點',
        'counts': 'Include 語法計數',
        'details': '偵測到的參照',
        'summary': '在 {files} 個字串值中找到 {total} 個 include-like 參照。',
        'no_matches': '沒有符合已知 writethedocs 風格樣式的 include 語法。',
    },
}

def load_json(path):
    with path.open(encoding='utf-8') as f:
        return json.load(f)

def walk_strings(obj, pointer='$'):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield from walk_strings(v, pointer + '.' + str(k))
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from walk_strings(v, pointer + '[' + str(i) + ']')
    elif isinstance(obj, str):
        yield pointer, obj

def choose_lang(strings, override):
    if override and override in I18N:
        return override
    for s in strings:
        if any(chr(0x4e00) <= ch <= chr(0x9fff) for ch in s):
            return 'zh'
    return 'en'

def detect(text):
    found = []
    for name, needle in PATTERNS.items():
        start = 0
        while True:
            idx = text.find(needle, start)
            if idx < 0:
                break
            tail = text[idx + len(needle):].strip()
            target = tail.split()[0] if tail else ''
            found.append({'syntax': name, 'target': target})
            start = idx + len(needle)
    return found

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', required=True)
    parser.add_argument('--output-dir', default='.')
    parser.add_argument('--language', default=None)
    args = parser.parse_args()

    input_path = Path(args.input)
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    data = load_json(input_path)
    strings = list(walk_strings(data))
    lang = choose_lang([s for _, s in strings], args.language)
    t = I18N.get(lang, I18N['en'])

    matches = []
    for pointer, text in strings:
        for item in detect(text):
            item['pointer'] = pointer
            matches.append(item)

    counts = {}
    for m in matches:
        counts[m['syntax']] = counts.get(m['syntax'], 0) + 1

    report = {
        'workflow_id': 'doccode_single_sourcing_inventory',
        'source_file': str(input_path),
        'language': lang,
        'summary': t['summary'].format(total=len(matches), files=len(strings)),
        'counts': counts,
        'matches': matches,
        'warnings': [] if matches else [t['no_matches']],
    }

    json_path = out_dir / 'single_source_report.json'
    md_path = out_dir / 'single_source_report.md'
    json_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')

    lines = ['# ' + t['title'], '', report['summary'], '', '## ' + t['counts']]
    if counts:
        lines += ['', '| Syntax | Count |', '| --- | ---: |']
        for k, v in sorted(counts.items()):
            lines.append('| ' + k + ' | ' + str(v) + ' |')
    else:
        lines += ['', t['no_matches']]
    lines += ['', '## ' + t['details']]
    for m in matches[:200]:
        lines.append('- `' + m['syntax'] + '` -> `' + m['target'] + '` (' + m['pointer'] + ')')
    if len(matches) > 200:
        lines.append('- ... ' + str(len(matches) - 200) + ' more')

    newline = chr(10)
    md_path.write_text(newline.join(lines) + newline, encoding='utf-8')
    print(str(json_path))
    print(str(md_path))

if __name__ == '__main__':
    main()
