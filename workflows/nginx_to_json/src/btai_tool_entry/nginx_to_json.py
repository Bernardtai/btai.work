#!/usr/bin/env python3
'''nginx_to_json: parse one nginx.conf into nginx.json or reject.json.

Planning-stage first draft. Uses crossplane parse only; no live nginx actions.
'''
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

try:
    import crossplane
except ImportError:
    crossplane = None


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description='Parse one nginx.conf to nginx.json via crossplane.')
    parser.add_argument('input', type=Path, help='Path to a single nginx.conf/.conf file')
    parser.add_argument('--output', type=Path, default=None, help='Destination nginx.json path')
    parser.add_argument('--output-dir', type=Path, default=None, help='Directory for nginx.json or reject.json')
    parser.add_argument('--language', default=None, help='Optional BCP-47/UI language for error summaries')
    return parser


def write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def success_path_for(input_path: Path, output: Path | None, output_dir: Path | None) -> Path:
    if output is not None:
        return output
    if output_dir is not None:
        return output_dir / 'nginx.json'
    return input_path.with_name('nginx.json')


def reject_path_for(input_path: Path, output: Path | None, output_dir: Path | None) -> Path:
    if output_dir is not None:
        return output_dir / 'reject.json'
    if output is not None:
        return output.parent / 'reject.json'
    return input_path.with_name('reject.json')


def strip_crossplane_location_suffix(message: str) -> str:
    if ' in ' not in message:
        return message
    head, tail = message.split(' in ', 1)
    if ':' in tail.split('/')[-1]:
        return head
    return message


def crossplane_parse_error_message(parsed: dict[str, Any]) -> str:
    for bucket in (parsed.get('errors') or [],):
        for item in bucket:
            if isinstance(item, dict) and item.get('error'):
                return strip_crossplane_location_suffix(str(item['error']))
    config = parsed.get('config') or []
    if config:
        for item in config[0].get('errors') or []:
            if isinstance(item, dict) and item.get('error'):
                return strip_crossplane_location_suffix(str(item['error']))
    return 'parse failed'


def fail(input_path: Path, output: Path | None, output_dir: Path | None, message: str) -> int:
    write_json(reject_path_for(input_path, output, output_dir), {'ok': False, 'error': message})
    return 0


def fail_parse(input_path: Path, output: Path | None, output_dir: Path | None, parsed: dict[str, Any]) -> int:
    return fail(
        input_path,
        output,
        output_dir,
        f'nginx.conf parse failed: {crossplane_parse_error_message(parsed)}',
    )


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    input_path = args.input

    if crossplane is None:
        return fail(input_path, args.output, args.output_dir, 'crossplane library is not installed')

    if not input_path.exists() or not input_path.is_file():
        return fail(input_path, args.output, args.output_dir, f'input is not a readable file: {input_path}')

    try:
        raw = input_path.read_text(encoding='utf-8')
    except OSError as exc:
        return fail(input_path, args.output, args.output_dir, f'cannot read input: {exc}')

    if not raw.strip():
        return fail(input_path, args.output, args.output_dir, 'input file is empty')

    try:
        parsed = crossplane.parse(str(input_path))
    except Exception as exc:
        return fail(input_path, args.output, args.output_dir, f'crossplane parse failed: {exc}')

    status = parsed.get('status')
    errors = parsed.get('errors') or []
    config = parsed.get('config') or []
    if status != 'ok' or errors:
        return fail_parse(input_path, args.output, args.output_dir, parsed)
    if config and (config[0].get('status') != 'ok' or config[0].get('errors')):
        return fail_parse(input_path, args.output, args.output_dir, parsed)

    parsed_tree: list[Any] = []
    if config:
        parsed_tree = config[0].get('parsed') or []

    payload = {
        'schema': 'nginx_to_json/1',
        'ok': True,
        'status': status,
        'errors': errors,
        'parsed': parsed_tree,
    }
    write_json(success_path_for(input_path, args.output, args.output_dir), payload)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
