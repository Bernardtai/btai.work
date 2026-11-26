#!/usr/bin/env python3
import argparse
import json
import re
from pathlib import Path
from urllib.parse import unquote

HEADING_RE = re.compile(r'^(#{1,6})\s+(.+?)\s*#*\s*$')
LINK_RE = re.compile(r'\[([^\]]*)\]\(#([^)]+)\)')


def slugify(text):
    s = text.strip().lower()
    s = s.replace('`', '')
    s = re.sub(r'[^\w\s-]', '', s, flags=re.UNICODE)
    s = re.sub(r'\s+', '-', s)
    s = re.sub(r'-+', '-', s).strip('-')
    return s or 'section'


def compute_slugs(headings):
    seen = {}
    out = []
    for h in headings:
        base = slugify(h['text'])
        count = seen.get(base, 0)
        slug = base if count == 0 else f'{base}-{count}'
        seen[base] = count + 1
        out.append({**h, 'slug': slug})
    return out


def _write_reject(output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    body = {'error': 'Input file is empty or not usable', 'ok': False}
    (output_dir / 'reject.json').write_text(
        json.dumps(body, ensure_ascii=False, indent=2) + '\n',
        encoding='utf-8',
    )


def parse_doc(path):
    lines = path.read_text(encoding='utf-8').splitlines()
    headings = []
    links = []
    for i, line in enumerate(lines, 1):
        m = HEADING_RE.match(line)
        if m:
            headings.append({
                'line': i,
                'level': len(m.group(1)),
                'text': m.group(2).strip(),
            })
        for lm in LINK_RE.finditer(line):
            links.append({
                'line': i,
                'text': lm.group(1),
                'fragment': unquote(lm.group(2)),
            })
    return headings, links


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--input', required=True)
    ap.add_argument('--output-dir', default='.')
    args = ap.parse_args()

    input_path = Path(args.input)
    output_dir = Path(args.output_dir)

    if not input_path.is_file():
        _write_reject(output_dir)
        return 2
    text = input_path.read_text(encoding='utf-8')
    if not text.strip():
        _write_reject(output_dir)
        return 2

    output_dir.mkdir(parents=True, exist_ok=True)

    raw_headings, links = parse_doc(input_path)
    headings = compute_slugs(raw_headings)
    slug_set = {h['slug'] for h in headings}

    checked = []
    missing = []
    for link in links:
        exists = link['fragment'] in slug_set
        item = {**link, 'exists': exists}
        checked.append(item)
        if not exists:
            missing.append(item)

    report = {
        'input': input_path.name,
        'headings': headings,
        'fragment_links': checked,
        'missing_fragments': missing,
        'summary': {
            'heading_count': len(headings),
            'fragment_link_count': len(checked),
            'missing_count': len(missing),
        },
    }

    json_path = output_dir / 'fragment_link_report.json'
    json_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')

    md_lines = [
        f'# Fragment link report: {input_path.name}',
        '',
        f'- Headings: {len(headings)}',
        f'- Fragment links: {len(checked)}',
        f'- Missing fragments: {len(missing)}',
        '',
    ]
    if missing:
        md_lines.append('## Missing fragments')
        for m in missing:
            md_lines.append(f"- line {m['line']}: [{m['text']}](#{m['fragment']})")
    else:
        md_lines.append('All in-page fragment links resolve.')

    md_path = output_dir / 'fragment_link_report.md'
    md_path.write_text('\n'.join(md_lines) + '\n', encoding='utf-8')

    print(json_path)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
