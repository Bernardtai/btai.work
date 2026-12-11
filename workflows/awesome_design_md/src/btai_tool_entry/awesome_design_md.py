#!/usr/bin/env python3
import argparse
import json
import re
import shutil
import sys
from pathlib import Path

FRONT_RE = re.compile(r'^---\s*\n(.*?)\n---\s*\n?', re.DOTALL)
HEX_RE = re.compile(r'^#?[0-9a-fA-F]{6}$')
REQUIRED_COLORS = ('primary', 'accent', 'background', 'text')
THEME_SCHEMA = 'awesome_design_md/theme/1'
REJECT_SCHEMA = 'awesome_design_md/reject/1'


def parse_front_matter(text):
    match = FRONT_RE.match(text)
    if not match:
        return {}
    result = {}
    for raw_line in match.group(1).splitlines():
        line = raw_line.strip()
        if not line or line.startswith('#') or ':' not in line:
            continue
        key, value = line.split(':', 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key:
            result[key] = value
    return result


def normalize_hex(value):
    if not value:
        return None
    normalized = value.strip().lower()
    if not normalized.startswith('#'):
        normalized = '#' + normalized
    if not HEX_RE.match(normalized):
        return None
    return normalized


def missing_token_error(key):
    if key == 'primary':
        return 'DESIGN.md front matter is missing the required primary token'
    return f'DESIGN.md front matter is missing the required {key} token'


def build_theme(tokens):
    colors = {}
    for key in REQUIRED_COLORS:
        if key not in tokens:
            return None, missing_token_error(key)
        normalized = normalize_hex(tokens[key])
        if normalized is None:
            return None, f'invalid hex for token {key}: {tokens[key]}'
        colors[key] = normalized

    theme = {
        'schema': THEME_SCHEMA,
        'colors': colors,
    }
    if 'name' in tokens:
        theme['name'] = tokens['name']
    if 'font' in tokens:
        theme['font'] = tokens['font']
    if 'radius' in tokens:
        theme['radius'] = tokens['radius']
    return theme, None


def write_json(path, payload):
    path.write_text(
        json.dumps(payload, sort_keys=True, ensure_ascii=False, indent=2) + '\n',
        encoding='utf-8',
    )


def write_reject(output_dir, error):
    write_json(output_dir / 'reject.json', {
        'error': error,
        'ok': False,
        'schema': REJECT_SCHEMA,
    })


def resolve_input_path(args):
    if args.input:
        return Path(args.input)
    if args.input_dir:
        return Path(args.input_dir) / args.design_filename
    return None


def main(argv=None):
    parser = argparse.ArgumentParser(
        description='Parse DESIGN.md front matter into canonical theme.json'
    )
    parser.add_argument('--input', help='Path to DESIGN.md')
    parser.add_argument('--input-dir', help='Directory containing DESIGN.md')
    parser.add_argument('--output-dir', required=True)
    parser.add_argument('--design-filename', default='DESIGN.md')
    args = parser.parse_args(argv)

    input_path = resolve_input_path(args)
    if input_path is None:
        parser.error('require --input or --input-dir')

    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    try:
        text = input_path.read_text(encoding='utf-8')
    except Exception as exc:
        write_reject(output_dir, f'cannot read {input_path}: {exc}')
        return 2

    shutil.copy2(input_path, output_dir / input_path.name)

    tokens = parse_front_matter(text)
    theme, error = build_theme(tokens)
    if error:
        write_reject(output_dir, error)
        return 2

    write_json(output_dir / 'theme.json', theme)
    return 0


if __name__ == '__main__':
    sys.exit(main())