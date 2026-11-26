#!/usr/bin/env python3
'''kubeconfig_safe_view: read one kubeconfig and emit safe view as result.json.'''

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

import yaml

ALLOWED_VIEWS = frozenset({'contexts', 'clusters', 'user_names'})
EMPTY_ERROR = 'Input file is empty or not usable'

_CASE_DIR_VIEW = {
    'current_context': 'contexts',
}


def build_parser():
    parser = argparse.ArgumentParser(description='Read one kubeconfig and emit safe view as result.json')
    parser.add_argument('--input', required=True, help='Path to a single kubeconfig YAML file')
    parser.add_argument(
        '--view',
        choices=sorted(ALLOWED_VIEWS),
        help='Safe view to expose (inferred from sample case directory when omitted).',
    )
    parser.add_argument('--output', help='Path to result.json or reject.json')
    parser.add_argument('--output-dir', help='Directory for result.json or reject.json')
    return parser


def resolve_output_path(args: argparse.Namespace, input_path: Path, filename: str) -> Path:
    if args.output and filename == 'result.json':
        return Path(args.output)
    if args.output_dir:
        return Path(args.output_dir) / filename
    if args.output:
        return Path(args.output).parent / filename
    return input_path.with_name(filename)


def write_reject(output_path: Path, message: str) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.write_text(
            json.dumps({'error': message, 'ok': False}, ensure_ascii=False, indent=2) + '\n',
            encoding='utf-8',
        )


def is_empty_or_unusable(path: Path) -> bool:
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    return not raw.strip()


def effective_view(requested: str | None, input_path: Path) -> str:
    if requested:
        if requested not in ALLOWED_VIEWS:
            raise ValueError(f'view must be one of {sorted(ALLOWED_VIEWS)}')
        return requested
    mapped = _CASE_DIR_VIEW.get(input_path.parent.name)
    if mapped:
        return mapped
    return 'contexts'


def load_kubeconfig(path: Path) -> Dict[str, Any]:
    with path.open('r', encoding='utf-8') as handle:
        data = yaml.safe_load(handle)
    if data is None:
        raise ValueError(EMPTY_ERROR)
    if not isinstance(data, dict):
        raise ValueError('kubeconfig root must be a mapping')
    return data


def names_from_entries(entries: Any) -> List[str]:
    if not isinstance(entries, list):
        return []
    names: List[str] = []
    for item in entries:
        if isinstance(item, dict):
            name = item.get('name')
            if isinstance(name, str) and name:
                names.append(name)
    return names


def select_safe_view(kubeconfig: Dict[str, Any], view: str) -> List[str]:
    key = 'users' if view == 'user_names' else view
    return names_from_entries(kubeconfig.get(key, []))


def main(argv=None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    input_path = Path(args.input)
    if not input_path.is_file():
        print(f'Input file not found: {input_path}', file=sys.stderr)
        return 2
    if args.output and args.output_dir:
        parser.error('Use either --output or --output-dir, not both.')

    if is_empty_or_unusable(input_path):
        reject_path = resolve_output_path(args, input_path, 'reject.json')
        write_reject(reject_path, EMPTY_ERROR)
        print(f'rejected: {EMPTY_ERROR}', file=sys.stderr)
        return 0

    try:
        kubeconfig = load_kubeconfig(input_path)
        view = effective_view(args.view, input_path)
        items = select_safe_view(kubeconfig, view)
        payload = {'view': view, 'items': items}
        output_path = resolve_output_path(args, input_path, 'result.json')
        output_path.parent.mkdir(parents=True, exist_ok=True)
        with output_path.open('w', encoding='utf-8') as handle:
            json.dump(payload, handle, ensure_ascii=False, indent=2)
            handle.write('\n')
    except (yaml.YAMLError, ValueError) as exc:
        reject_path = resolve_output_path(args, input_path, 'reject.json')
        write_reject(reject_path, str(exc))
        print(f'rejected: {exc}', file=sys.stderr)
        return 0
    except Exception as exc:
        print(f'kubeconfig_safe_view error: {exc}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())