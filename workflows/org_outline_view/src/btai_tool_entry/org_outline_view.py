#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

try:
    import orgparse
except ImportError:
    orgparse = None  # type: ignore[assignment]

VIEWS = frozenset({'headings', 'todo', 'drawers'})
EMPTY_ERROR = 'Input file is empty or not usable'

_CASE_DIR_VIEW = {
    'heading_outline': 'headings',
}

DRAWER_RE = re.compile(r'^\s*:([A-Za-z0-9_-]+):\s*$', re.MULTILINE)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description='Read one Org file and emit an outline view.')
    parser.add_argument('--input', required=True, help='Path to a single .org file')
    parser.add_argument(
        '--view',
        choices=sorted(VIEWS),
        help='Outline view (headings, todo, drawers). Inferred from sample case directory when omitted.',
    )
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--output', help='Path for result.json or reject.json')
    group.add_argument('--output-dir', help='Directory for result.json, report.md, or reject.json')
    return parser


def resolve_output_dir(args: argparse.Namespace, input_path: Path) -> Path:
    if args.output_dir:
        return Path(args.output_dir)
    if args.output:
        return Path(args.output).parent
    return input_path.parent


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
        if requested not in VIEWS:
            raise ValueError(f'view must be one of {sorted(VIEWS)}')
        return requested
    mapped = _CASE_DIR_VIEW.get(input_path.parent.name)
    if mapped:
        return mapped
    return 'headings'


def load_org(path: Path):
    if orgparse is None:
        raise RuntimeError('orgparse is required: pip install orgparse')
    return orgparse.load(str(path))


def extract_headings(root):
    out = []
    def walk(node):
        heading = getattr(node, 'heading', None)
        if heading:
            out.append({'level': node.level, 'title': heading})
        for child in getattr(node, 'children', []):
            walk(child)
    walk(root)
    return out


def extract_todos(root):
    out = []
    def walk(node):
        todo = getattr(node, 'todo', None)
        if todo:
            out.append({'level': node.level, 'todo': todo, 'title': node.heading or ''})
        for child in getattr(node, 'children', []):
            walk(child)
    walk(root)
    return out


def extract_drawers(root):
    out = []
    def walk(node):
        body = getattr(node, 'body', '') or ''
        for name in DRAWER_RE.findall(body):
            out.append({'level': node.level, 'drawer': name, 'title': node.heading or ''})
        for child in getattr(node, 'children', []):
            walk(child)
    walk(root)
    return out


def render_markdown(result: dict, view: str) -> str:
    lines = [f'# Org outline: {view}', '']
    if view == 'headings':
        lines.append('| Level | Title |')
        lines.append('| --- | --- |')
        for item in result['items']:
            lines.append(f"| {item['level']} | {item['title']} |")
    elif view == 'todo':
        lines.append('| Level | TODO | Title |')
        lines.append('| --- | --- | --- |')
        for item in result['items']:
            lines.append(f"| {item['level']} | {item['todo']} | {item['title']} |")
    else:
        lines.append('| Level | Drawer | Title |')
        lines.append('| --- | --- | --- |')
        for item in result['items']:
            lines.append(f"| {item['level']} | {item['drawer']} | {item['title']} |")
    return '\n'.join(lines) + '\n'


def write_result_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8') as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write('\n')


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    input_path = Path(args.input)
    if not input_path.is_file():
        print(f'Input file not found: {input_path}', file=sys.stderr)
        return 2

    out_dir = resolve_output_dir(args, input_path)

    if is_empty_or_unusable(input_path):
        reject_path = resolve_output_path(args, input_path, 'reject.json')
        write_reject(reject_path, EMPTY_ERROR)
        print(f'rejected: {EMPTY_ERROR}', file=sys.stderr)
        return 0

    try:
        view = effective_view(args.view, input_path)
        root = load_org(input_path)
        if view == 'headings':
            items = extract_headings(root)
        elif view == 'todo':
            items = extract_todos(root)
        else:
            items = extract_drawers(root)

        result = {
            'view': view,
            'source': str(input_path.resolve()),
            'items': items,
        }
        result_path = resolve_output_path(args, input_path, 'result.json')
        write_result_json(result_path, result)
        md = render_markdown(result, view)
        (out_dir / 'report.md').write_text(md, encoding='utf-8')
    except Exception as exc:
        reject_path = resolve_output_path(args, input_path, 'reject.json')
        write_reject(reject_path, str(exc))
        print(f'rejected: {exc}', file=sys.stderr)
        return 0
    return 0


if __name__ == '__main__':
    raise SystemExit(main())