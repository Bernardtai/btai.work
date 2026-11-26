import argparse
import hashlib
import json
import sys
from pathlib import Path

LANG_PACKS = {
    'en': {
        'title': '# Canonical JSON Report',
        'input': '## Input',
        'file': 'File',
        'bytes': 'Bytes',
        'top_type': 'Top-level type',
        'rules': '## Canonicalization Rules',
        'sort_keys': 'sort_keys=True (recursive object key sorting)',
        'ensure_ascii': 'ensure_ascii=False',
        'indent': 'Indent',
        'compact': 'compact (separators=, : )',
        'output': '## Output',
        'output_file': 'File',
        'path': 'Path',
        'sha256': 'SHA-256',
        'top_keys': 'Top-level keys',
        'total_keys': 'Total object keys',
        'max_depth': 'Max depth',
        'notes': '## Notes',
        'note1': 'No JSON Schema validation was performed.',
        'note2': 'No multi-file merge was performed.',
        'note3': 'No semantic rewrite of keys or values was performed.',
    },
    'zh': {
        'title': '# Canonical JSON 報告',
        'input': '## 輸入',
        'file': '檔案',
        'bytes': '位元組數',
        'top_type': '頂層型別',
        'rules': '## Canonical 規則',
        'sort_keys': 'sort_keys=True（遞迴排序物件鍵）',
        'ensure_ascii': 'ensure_ascii=False',
        'indent': '縮排',
        'compact': '緊湊（separators=, : ）',
        'output': '## 輸出',
        'output_file': '檔案',
        'path': '路徑',
        'sha256': 'SHA-256',
        'top_keys': '頂層鍵',
        'total_keys': '物件鍵總數',
        'max_depth': '最大深度',
        'notes': '## 備註',
        'note1': '未執行 JSON Schema 驗證。',
        'note2': '未合併多檔。',
        'note3': '未改寫鍵名或值的語意。',
    },
}

def detect_lang(obj, override):
    if override and override != 'auto':
        return override
    text = json.dumps(obj, ensure_ascii=False)
    for ch in text:
        if 0x4e00 <= ord(ch) <= 0x9fff:
            return 'zh'
    return 'en'

def analyze(obj, depth=1):
    total = 0
    max_depth = depth
    if isinstance(obj, dict):
        total += len(obj)
        for value in obj.values():
            child_total, child_depth = analyze(value, depth + 1)
            total += child_total
            if child_depth > max_depth:
                max_depth = child_depth
    elif isinstance(obj, list):
        for value in obj:
            child_total, child_depth = analyze(value, depth + 1)
            total += child_total
            if child_depth > max_depth:
                max_depth = child_depth
    return total, max_depth

def dumps_canonical(obj, indent):
    if indent is None:
        return json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(',', ':'))
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, indent=indent)

def build_report(pack, input_path, input_bytes, obj, output_path, output_bytes, sha256, indent):
    top_type = type(obj).__name__
    top_keys = sorted(obj.keys()) if isinstance(obj, dict) else []
    total_keys, max_depth = analyze(obj)
    indent_text = pack['compact'] if indent is None else str(indent)
    top_keys_text = ', '.join(top_keys) if top_keys else '(none)'
    lines = [
        pack['title'],
        '',
        pack['input'],
        '- ' + pack['file'] + ': ' + input_path.name,
        '- ' + pack['bytes'] + ': ' + str(input_bytes),
        '- ' + pack['top_type'] + ': ' + top_type,
        '',
        pack['rules'],
        '- ' + pack['sort_keys'],
        '- ' + pack['ensure_ascii'],
        '- ' + pack['indent'] + ': ' + indent_text,
        '',
        pack['output'],
        '- ' + pack['output_file'] + ': ' + output_path.name,
        '- ' + pack['path'] + ': ' + str(output_path),
        '- ' + pack['bytes'] + ': ' + str(output_bytes),
        '- ' + pack['sha256'] + ': ' + sha256,
        '- ' + pack['top_keys'] + ': ' + top_keys_text,
        '- ' + pack['total_keys'] + ': ' + str(total_keys),
        '- ' + pack['max_depth'] + ': ' + str(max_depth),
        '',
        pack['notes'],
        '- ' + pack['note1'],
        '- ' + pack['note2'],
        '- ' + pack['note3'],
        '',
    ]
    return chr(10).join(lines)

def main(argv=None):
    parser = argparse.ArgumentParser(description='Canonicalize one JSON file with stable key order.')
    parser.add_argument('input', help='Path to one .json file')
    parser.add_argument('--output-dir', default=None, help='Output directory; default is input file directory')
    parser.add_argument('--indent', type=int, default=None, help='Indent width; default compact')
    parser.add_argument('--lang', default='auto', help='Report language: auto, en, zh')
    args = parser.parse_args(argv)

    input_path = Path(args.input)
    if not input_path.is_file():
        print('Input file not found: ' + str(input_path), file=sys.stderr)
        return 2

    output_dir = Path(args.output_dir) if args.output_dir else input_path.parent
    output_dir.mkdir(parents=True, exist_ok=True)

    raw = input_path.read_bytes()
    try:
        obj = json.loads(raw.decode('utf-8'))
    except Exception as exc:
        print('JSON parse error: ' + str(exc), file=sys.stderr)
        return 1

    canonical_text = dumps_canonical(obj, args.indent)
    output_path = output_dir / 'canonical.json'
    output_path.write_text(canonical_text, encoding='utf-8')
    output_bytes = output_path.read_bytes()
    sha256 = hashlib.sha256(output_bytes).hexdigest()

    lang = detect_lang(obj, args.lang)
    pack = LANG_PACKS.get(lang, LANG_PACKS['en'])
    report = build_report(pack, input_path, len(raw), obj, output_path, len(output_bytes), sha256, args.indent)
    report_path = output_dir / 'canonical_report.md'
    report_path.write_text(report, encoding='utf-8')

    print(str(report_path))
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
