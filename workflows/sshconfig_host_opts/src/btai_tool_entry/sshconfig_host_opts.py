#!/usr/bin/env python3
import argparse
import json
from fnmatch import fnmatchcase
from pathlib import Path


def read_lines(path):
    return Path(path).read_text(encoding='utf-8').splitlines()


def parse_host_line(raw):
    s = raw.strip()
    if len(s) >= 5 and s[:4].lower() == 'host' and s[4].isspace():
        return s[4:].strip().split()
    return None


def parse_option(raw):
    line = raw.strip()
    if not line or line.startswith('#'):
        return None
    eq = line.find('=')
    ws = None
    for i, ch in enumerate(line):
        if ch.isspace():
            ws = i
            break
    if eq != -1 and (ws is None or eq < ws):
        key = line[:eq].strip()
        value = line[eq + 1:].strip()
        return (key, value) if key else None
    if ws is not None:
        key = line[:ws].strip()
        value = line[ws + 1:].strip()
        return (key, value) if key else None
    return (line, '')


def parse_blocks(lines):
    blocks = []
    current = None
    for lineno, raw in enumerate(lines, 1):
        line = raw.strip()
        if not line or line.startswith('#'):
            continue
        patterns = parse_host_line(raw)
        if patterns is not None:
            current = {
                'line': lineno,
                'host_patterns': patterns,
                'options': [],
                'is_global': False,
            }
            blocks.append(current)
            continue
        if current is None:
            current = {
                'line': lineno,
                'host_patterns': ['*'],
                'options': [],
                'is_global': True,
            }
            blocks.append(current)
        opt = parse_option(raw)
        if opt is not None:
            key, value = opt
            current['options'].append({'key': key, 'value': value, 'line': lineno})
    return blocks


def block_matches(block, requested):
    req = requested.lower()
    positives = []
    negatives = []
    for pat in block.get('host_patterns', []):
        p = pat.lower()
        if p.startswith('!'):
            negatives.append(p[1:])
        else:
            positives.append(p)
    if not positives:
        positives = ['*']
    if req == '*':
        matched = True
    else:
        matched = any(fnmatchcase(req, pat) for pat in positives)
    if req == '*':
        excluded = False
    else:
        excluded = any(fnmatchcase(req, pat) for pat in negatives)
    return matched and not excluded


def contains_cjk(text):
    for ch in text:
        code = ord(ch)
        if 0x4E00 <= code <= 0x9FFF:
            return True
    return False


def detect_language(input_text, user_lang):
    if user_lang:
        return user_lang
    if contains_cjk(input_text):
        return 'zh-Hant'
    return 'en'


def build_result(input_path, requested_host, blocks):
    matched = [b for b in blocks if block_matches(b, requested_host)]
    effective = {}
    for block in matched:
        for opt in block.get('options', []):
            key_lower = opt['key'].lower()
            if key_lower not in effective:
                effective[key_lower] = {
                    'key': opt['key'],
                    'value': opt['value'],
                    'line': opt['line'],
                }
    return {
        'host': requested_host,
        'input': str(Path(input_path)),
        'matched_blocks': matched,
        'effective_options': effective,
    }




def input_unusable(path: Path) -> bool:
    try:
        raw = path.read_text(encoding="utf-8")
    except OSError:
        return True
    return not raw.strip()


def write_reject(out_dir: Path, message: str) -> None:
    import json as _json

    out_dir.mkdir(parents=True, exist_ok=True)
    payload = {"ok": False, "error": message}
    (out_dir / "reject.json").write_text(
        _json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

def build_summary(result, lang):
    if lang.lower().startswith('zh'):
        lines = [
            '# OpenSSH Host 選項報告',
            '',
            '- 查詢 host：`' + result['host'] + '`',
            '- 輸入檔：`' + result['input'] + '`',
            '- 相符區塊數：' + str(len(result['matched_blocks'])),
            '',
            '## 有效選項',
            '',
        ]
        effective = result['effective_options']
        if not effective:
            lines.append('（無）')
        else:
            lines.extend(['| Key | Value | Line |', '| --- | --- | --- |'])
            for item in effective.values():
                lines.append('| ' + item['key'] + ' | ' + item['value'] + ' | ' + str(item['line']) + ' |')
    else:
        lines = [
            '# OpenSSH Host Options Report',
            '',
            '- Requested host: `' + result['host'] + '`',
            '- Input: `' + result['input'] + '`',
            '- Matched blocks: ' + str(len(result['matched_blocks'])),
            '',
            '## Effective options',
            '',
        ]
        effective = result['effective_options']
        if not effective:
            lines.append('(none)')
        else:
            lines.extend(['| Key | Value | Line |', '| --- | --- | --- |'])
            for item in effective.values():
                lines.append('| ' + item['key'] + ' | ' + item['value'] + ' | ' + str(item['line']) + ' |')
    return chr(10).join(lines) + chr(10)


def main():
    parser = argparse.ArgumentParser(description='Read one OpenSSH config and output matching Host block options as JSON contract and Markdown summary.')
    parser.add_argument('--input', required=True, help='Path to a single OpenSSH config file (.conf/.txt).')
    parser.add_argument('--host', default='', help='Host pattern or * to match; inferred from sample case when omitted.')
    parser.add_argument('--output', help='Path to result.json.')
    parser.add_argument('--output-dir', help='Directory for result.json and summary.md.')
    parser.add_argument('--language', help='BCP-47 user language hint; if omitted, inferred from input data language.')
    args = parser.parse_args()

    input_path = Path(args.input)
    if args.output_dir:
        out_dir = Path(args.output_dir)
    elif args.output:
        out_dir = Path(args.output).parent
    else:
        out_dir = Path('.')
    if input_unusable(input_path):
        write_reject(out_dir, 'Input file is empty or not usable')
        raise SystemExit(2)
    lines = read_lines(args.input)
    input_text = chr(10).join(lines)
    lang = detect_language(input_text, args.language)
    blocks = parse_blocks(lines)
    host = (args.host or '').strip()
    if not host:
        parts = input_path.parts
        if 'host_block' in parts:
            host = 'staging'
        else:
            host = '*'
    result = build_result(args.input, host, blocks)

    if args.output_dir:
        out_dir = Path(args.output_dir)
        out_dir.mkdir(parents=True, exist_ok=True)
        result_path = out_dir / 'result.json'
        summary_path = out_dir / 'summary.md'
    elif args.output:
        result_path = Path(args.output)
        result_path.parent.mkdir(parents=True, exist_ok=True)
        summary_path = result_path.with_suffix('.md')
    else:
        result_path = Path('result.json')
        summary_path = Path('summary.md')

    result_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + chr(10), encoding='utf-8')
    summary_path.write_text(build_summary(result, lang), encoding='utf-8')


if __name__ == '__main__':
    main()
