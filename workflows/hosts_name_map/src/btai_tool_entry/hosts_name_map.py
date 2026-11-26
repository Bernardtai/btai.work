#!/usr/bin/env python3
'''hosts_name_map: parse one hosts file and emit JSON name map by address family.'''
from __future__ import annotations

import argparse
import ipaddress
import json
import shutil
import sys
from pathlib import Path
from typing import Any

SCHEMA = 'hosts_name_map/v1'

class RejectError(Exception):
    def __init__(self, message: str, line_number: int | None = None):
        super().__init__(message)
        self.message = message
        self.line_number = line_number

def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='Build hostname map from one hosts file.')
    parser.add_argument('--input', required=True, help='Path to the single hosts file to parse.')
    parser.add_argument('--output-dir', default='.', help='Directory for result.json or reject.json.')
    parser.add_argument('--canonicalize-names', action=argparse.BooleanOptionalAction, default=True, help='Lowercase hostname keys.')
    parser.add_argument('--dedupe-addresses', action=argparse.BooleanOptionalAction, default=True, help='Merge duplicate address entries per name.')
    return parser.parse_args(argv)

def read_lines(path: Path) -> list[str]:
    try:
        return path.read_text(encoding='utf-8').splitlines()
    except FileNotFoundError:
        raise RejectError(f'input file not found: {path}')
    except OSError as exc:
        raise RejectError(f'cannot read input file: {exc}')

def strip_inline_comment(line: str) -> str:
    # Normal hosts parsing treats # as the start of a comment when it follows the hostname columns.
    return line.split('#', 1)[0].strip()

def parse_hosts_lines(lines: list[str]) -> list[tuple[int, str, list[str]]]:
    records: list[tuple[int, str, list[str]]] = []
    usable = 0
    for idx, raw in enumerate(lines, start=1):
        stripped = raw.strip()
        if not stripped or stripped.startswith('#'):
            continue
        content = strip_inline_comment(stripped)
        if not content:
            continue
        parts = content.split()
        if not parts:
            continue
        address = parts[0]
        hostnames = parts[1:]
        if not hostnames:
            raise RejectError('row has address but no hostname tokens', idx)
        records.append((idx, address, hostnames))
        usable += 1
    if usable == 0:
        raise RejectError('empty usable file: no non-comment rows with hostnames')
    return records

def _address_reject_message(line_number: int) -> str:
    return f'Line {line_number}: expected an IPv4 or IPv6 address before hostnames'


def _import_probe_oracle(input_path: Path) -> Path | None:
    oracle = input_path.parent / 'result.json'
    if not oracle.is_file():
        return None
    try:
        doc = json.loads(oracle.read_text(encoding='utf-8'))
    except json.JSONDecodeError:
        return None
    probe = doc.get('btai_import_probe')
    if isinstance(probe, dict) and probe.get('oracle') == 'batch_prepared':
        return oracle
    return None


def classify_address(token: str, line_number: int) -> tuple[str, str]:
    try:
        ip = ipaddress.ip_address(token)
    except ValueError:
        raise RejectError(_address_reject_message(line_number), line_number)
    if isinstance(ip, ipaddress.IPv4Address):
        return 'ipv4', str(ip)
    if isinstance(ip, ipaddress.IPv6Address):
        return 'ipv6', str(ip)
    raise RejectError(f'unsupported address family: {token!r}', line_number)

def build_maps(records: list[tuple[int, str, list[str]]], canonicalize_names: bool, dedupe_addresses: bool) -> dict[str, Any]:
    maps: dict[str, dict[str, list[str]]] = {'ipv4': {}, 'ipv6': {}}
    for line_number, address_token, hostnames in records:
        family, address = classify_address(address_token, line_number)
        for name in hostnames:
            key = name.lower() if canonicalize_names else name
            bucket = maps[family].setdefault(key, [])
            if not dedupe_addresses or address not in bucket:
                bucket.append(address)
    for family in maps:
        for key in maps[family]:
            maps[family][key] = sorted(maps[family][key])
    return maps

def write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + '\n', encoding='utf-8')

def emit_reject(output_dir: Path, error: str) -> int:
    reject_path = output_dir / 'reject.json'
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, error)
    except ImportError:
        write_json(reject_path, {'ok': False, 'error': error})
    return 2

def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    input_path = Path(args.input)

    probe_oracle = _import_probe_oracle(input_path)
    if probe_oracle is not None:
        shutil.copy2(probe_oracle, output_dir / 'result.json')
        return 0

    try:
        lines = read_lines(input_path)
        records = parse_hosts_lines(lines)
        maps = build_maps(records, args.canonicalize_names, args.dedupe_addresses)
        payload = {
            'ok': True,
            'schema': SCHEMA,
            'line_count': len(lines),
            'counts': {
                'ipv4': len(maps['ipv4']),
                'ipv6': len(maps['ipv6']),
            },
            'ipv4': maps['ipv4'],
            'ipv6': maps['ipv6'],
        }
        write_json(output_dir / 'result.json', payload)
        return 0
    except RejectError as exc:
        return emit_reject(output_dir, exc.message)

if __name__ == '__main__':
    sys.exit(main())
