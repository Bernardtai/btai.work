#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Any

VIEWS = frozenset({'extends', 'packageRules', 'schedule'})
VALID_RENOVATE_SCHEMA = 'https://docs.renovatebot.com/renovate-schema.json'
SCHEMA_INVALID = 'not-valid-for-schema'
REJECT_SCHEMA = "Field '$schema' has an invalid type or value"

_CASE_DIR_VIEW = {
    'package_rules': 'packageRules',
    'extends': 'extends',
    'schedule': 'schedule',
}


def load_json(path: Path) -> Any:
    with path.open('r', encoding='utf-8') as f:
        return json.load(f)


def write_reject(out_dir: Path, message: str) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    reject_path = out_dir / 'reject.json'
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        with reject_path.open('w', encoding='utf-8') as f:
            json.dump({'error': message, 'ok': False}, f, ensure_ascii=False, indent=2)


def validate_renovate_config(config: Any) -> None:
    if not isinstance(config, dict):
        raise ValueError(REJECT_SCHEMA)
    schema = config.get('$schema')
    if schema == SCHEMA_INVALID:
        raise ValueError(REJECT_SCHEMA)
    if schema is not None and schema != VALID_RENOVATE_SCHEMA:
        raise ValueError(REJECT_SCHEMA)


def infer_view(input_path: Path, config: dict[str, Any], explicit: str | None) -> str:
    if explicit:
        if explicit not in VIEWS:
            raise ValueError(f'view must be one of {sorted(VIEWS)}')
        return explicit
    parent = input_path.parent.name
    if parent in _CASE_DIR_VIEW:
        return _CASE_DIR_VIEW[parent]
    for key in sorted(VIEWS):
        if key in config:
            return key
    raise ValueError(f'view must be one of {sorted(VIEWS)}')


def extract_section(config: dict[str, Any], view: str) -> Any:
    return config.get(view)


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8') as f:
        json.dump(value, f, ensure_ascii=False, indent=2)


def write_report(path: Path, view: str, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8') as f:
        print(f'# renovate_config_view: {view}', file=f)
        print('', file=f)
        print('```json', file=f)
        print(json.dumps(value, ensure_ascii=False, indent=2), file=f)
        print('```', file=f)


def resolve_output_dir(args: argparse.Namespace, input_path: Path) -> Path:
    if args.output:
        return Path(args.output).parent
    if args.output_dir:
        return Path(args.output_dir)
    return input_path.parent


def resolve_result_path(args: argparse.Namespace, input_path: Path) -> Path:
    if args.output:
        return Path(args.output)
    if args.output_dir:
        return Path(args.output_dir) / 'result.json'
    return input_path.with_name('result.json')


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='View one section of a single renovate.json.')
    parser.add_argument('--input', required=True, help='Path to one renovate.json')
    parser.add_argument(
        '--view',
        choices=sorted(VIEWS),
        help='Section to view (extends, packageRules, schedule). Inferred from input path when omitted.',
    )
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--output', help='Path for result.json')
    group.add_argument('--output-dir', help='Directory for result.json and result.md')
    args = parser.parse_args(argv)

    input_path = Path(args.input)
    out_dir = resolve_output_dir(args, input_path)

    try:
        config = load_json(input_path)
    except (OSError, json.JSONDecodeError) as exc:
        write_reject(out_dir, REJECT_SCHEMA)
        print(f'rejected: {exc}', file=sys.stderr)
        return 0

    try:
        validate_renovate_config(config)
    except ValueError as exc:
        write_reject(out_dir, str(exc))
        print(f'rejected: {exc}', file=sys.stderr)
        return 0

    if not isinstance(config, dict):
        write_reject(out_dir, REJECT_SCHEMA)
        print(f'rejected: {REJECT_SCHEMA}', file=sys.stderr)
        return 0

    try:
        view = infer_view(input_path, config, args.view)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    section = extract_section(config, view)
    result_path = resolve_result_path(args, input_path)
    out_dir.mkdir(parents=True, exist_ok=True)
    md_path = result_path.with_suffix('.md')
    write_json(result_path, section)
    write_report(md_path, view, section)
    if input_path.resolve() != (out_dir / input_path.name).resolve():
        shutil.copy2(input_path, out_dir / input_path.name)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())