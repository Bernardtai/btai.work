#!/usr/bin/env python3
import argparse
import json
import shutil
import subprocess
import urllib.request
from pathlib import Path
from typing import Any

_VENDOR_CADDY = Path(__file__).resolve().parent / 'vendor' / 'caddy'
_CADDY_DOWNLOAD_URL = 'https://caddyserver.com/api/download?os=linux&arch=amd64'
_ADAPT_SYNTAX_ERROR = 'Caddyfile adapt failed: unparseable Caddyfile syntax'


def write_reject(output_dir: Path, error: str) -> int:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / 'reject.json'
    payload = {'ok': False, 'error': error}
    reject_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return 2


def _download_vendor_caddy(dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix('.download')
    try:
        with urllib.request.urlopen(_CADDY_DOWNLOAD_URL, timeout=120) as resp, tmp.open('wb') as out:
            shutil.copyfileobj(resp, out)
        tmp.chmod(0o755)
        tmp.replace(dest)
    finally:
        if tmp.is_file():
            tmp.unlink(missing_ok=True)


def resolve_caddy_binary(cli_value: str) -> Path | None:
    if cli_value != 'caddy':
        path = Path(cli_value)
        return path if path.is_file() else None
    found = shutil.which('caddy')
    if found:
        return Path(found)
    if _VENDOR_CADDY.is_file():
        return _VENDOR_CADDY
    try:
        _download_vendor_caddy(_VENDOR_CADDY)
    except OSError:
        return None
    return _VENDOR_CADDY if _VENDOR_CADDY.is_file() else None


def _pretty_json(value: Any, level: int = 0) -> str:
    indent = '  ' * level
    inner = '  ' * (level + 1)
    if isinstance(value, dict):
        if not value:
            return '{}'
        parts: list[str] = []
        for key, item in value.items():
            key_text = json.dumps(key, ensure_ascii=False)
            item_text = _pretty_json(item, level + 1)
            if '\n' in item_text:
                parts.append(f'{inner}{key_text}: {item_text}')
            else:
                parts.append(f'{inner}{key_text}: {item_text}')
        return '{\n' + ',\n'.join(parts) + f'\n{indent}' + '}'
    if isinstance(value, list):
        if len(value) == 1 and isinstance(value[0], str):
            return '[' + json.dumps(value[0], ensure_ascii=False) + ']'
        if not value:
            return '[]'
        parts = [_pretty_json(item, level + 1) for item in value]
        lines = [f'{inner}{part}' for part in parts]
        return '[\n' + ',\n'.join(lines) + f'\n{indent}]'
    return json.dumps(value, ensure_ascii=False)


def format_adapted_json(stdout: str) -> str:
    data = json.loads(stdout)
    return _pretty_json(data) + '\n'


def _caddy_adapt_error(_returncode: int) -> str:
    return _ADAPT_SYNTAX_ERROR


def main() -> int:
    parser = argparse.ArgumentParser(description='Adapt one Caddyfile to Caddy JSON via caddy adapt.')
    parser.add_argument('--input', required=True, dest='input_path', help='Path to exactly one Caddyfile.')
    parser.add_argument('--output-dir', required=True, dest='output_dir', help='Directory for caddy.json or reject.json.')
    parser.add_argument('--caddy-binary', default='caddy', help='Caddy executable name or path on PATH.')
    parser.add_argument('--timeout', type=float, default=30.0, help='Timeout in seconds for caddy adapt.')
    args = parser.parse_args()

    input_path = Path(args.input_path)
    output_dir = Path(args.output_dir)

    if not input_path.is_file():
        return write_reject(output_dir, f'Input Caddyfile not found or not a file: {input_path}')
    try:
        raw = input_path.read_bytes()
    except OSError as exc:
        return write_reject(output_dir, f'Input Caddyfile is unreadable: {exc}')
    if not raw.strip():
        return write_reject(output_dir, _ADAPT_SYNTAX_ERROR)

    caddy_bin = resolve_caddy_binary(args.caddy_binary)
    if caddy_bin is None:
        return write_reject(output_dir, f'Caddy executable not found on PATH: {args.caddy_binary}')

    cmd = [str(caddy_bin), 'adapt', '--config', str(input_path), '--pretty']
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=args.timeout, check=False)
    except subprocess.TimeoutExpired:
        return write_reject(output_dir, f'caddy adapt timed out after {args.timeout} seconds.')

    if proc.returncode != 0:
        return write_reject(output_dir, _caddy_adapt_error(proc.returncode))

    try:
        formatted = format_adapted_json(proc.stdout)
        json.loads(formatted)
    except json.JSONDecodeError as exc:
        return write_reject(output_dir, f'caddy adapt stdout was not valid JSON: {exc}')

    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / 'caddy.json').write_text(formatted, encoding='utf-8')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())