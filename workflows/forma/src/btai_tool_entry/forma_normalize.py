#!/usr/bin/env python3
'''Offline normalizer for Forma-3D headless build capture runs.

Reads only inside the provided capture root or single .markdown capture file.
Never uses the network and never reads a sibling result.json.
'''
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

SCHEMA_VERSION = '1.0.0'
FORBIDDEN_TOP_LEVEL = {'features.on_demand', 'llm.openrouter'}

@dataclass
class CaptureInput:
    capture_path: Path
    is_directory: bool
    files: List[Path] = field(default_factory=list)

def parse_args(argv: Optional[List[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='Normalize a Forma-3D headless build capture into canonical JSON.')
    parser.add_argument('capture', nargs='?', default=None, help='Capture root directory or single .markdown capture file (positional form used by the build runner).')
    parser.add_argument('--capture-dir', '--capture-path', dest='capture_path', default=None, help='Capture root directory or single .markdown capture file.')
    parser.add_argument('--output', dest='output_path', default=None, help='Output result.json path.')
    parser.add_argument('--strict', action='store_true', help='Fail on unknown top-level keys in vendor JSON.')
    parser.add_argument('--pretty', action='store_true', help='Pretty-print JSON.')
    parser.add_argument('--language', default=None, help='User language hint for emitted messages.')
    args = parser.parse_args(argv)
    if not args.capture_path:
        args.capture_path = args.capture
    if not args.capture_path:
        parser.error('the following arguments are required: <capture> (positional) or --capture-dir/--capture-path')
    return args

def _write_reject(output_path: Path, error: str) -> None:
    reject_path = output_path.with_name('reject.json')
    reject_path.parent.mkdir(parents=True, exist_ok=True)
    reject_path.write_text(json.dumps({'error': error, 'ok': False}, ensure_ascii=False, indent=2, sort_keys=True) + '\n', encoding='utf-8')

def validate_capture(capture_path: Path) -> CaptureInput:
    if not capture_path.exists():
        raise ValueError(f'capture path does not exist: {capture_path}')
    if capture_path.is_dir():
        files = sorted(p for p in capture_path.rglob('*') if p.is_file() and p.name not in {'result.json', 'reject.json'})
        if not files:
            raise ValueError('capture directory is empty')
        return CaptureInput(capture_path=capture_path, is_directory=True, files=files)
    if capture_path.suffix.lower() != '.markdown':
        raise ValueError('capture file must have .markdown extension')
    return CaptureInput(capture_path=capture_path, is_directory=False, files=[capture_path])

def read_text(path: Path) -> str:
    return path.read_text(encoding='utf-8', errors='replace')

def load_json_if_exists(path: Path) -> Optional[Any]:
    if not path.exists() or path.name in {'result.json', 'reject.json'}:
        return None
    try:
        return json.loads(read_text(path))
    except json.JSONDecodeError as exc:
        raise ValueError(f'corrupt JSON in {path.name}: {exc}') from exc

def load_vendor_artifacts(capture: CaptureInput, strict: bool) -> Dict[str, Any]:
    data: Dict[str, Any] = {'manifest': None, 'run_meta': None, 'build': None, 'stdout': '', 'stderr': '', 'exit_code': None, 'markdown': ''}
    for path in capture.files:
        name = path.name.lower()
        if name == 'manifest.json':
            data['manifest'] = load_json_if_exists(path)
        elif name in {'run.meta', 'run_meta.json'}:
            data['run_meta'] = load_json_if_exists(path)
        elif name == 'build.json':
            data['build'] = load_json_if_exists(path)
        elif name in {'stdout.log', 'stdout.txt'}:
            data['stdout'] = read_text(path)
        elif name in {'stderr.log', 'stderr.txt'}:
            data['stderr'] = read_text(path)
        elif name in {'exit_code.txt', 'exitcode.txt'}:
            raw = read_text(path).strip()
            data['exit_code'] = int(raw) if re.fullmatch(r'-?[0-9]+', raw) else None
        elif path.suffix.lower() == '.markdown':
            data['markdown'] = read_text(path)
    if strict:
        for key in ('manifest', 'run_meta', 'build'):
            obj = data.get(key)
            if isinstance(obj, dict):
                unknown = set(obj) - {'run_id', 'started_at', 'finished_at', 'exit_code', 'status', 'artifacts', 'messages', 'environment', 'forma', 'features', 'llm'}
                if unknown:
                    raise ValueError(f'unknown top-level keys in {key}: {sorted(unknown)}')
    if not any([data['manifest'], data['run_meta'], data['build'], data['stdout'], data['stderr'], data['markdown']]):
        raise ValueError('no recognized capture artifacts found')
    return data

def parse_markdown_messages(text: str) -> List[Dict[str, Any]]:
    messages = []
    for idx, line in enumerate(text.splitlines(), start=1):
        if line.strip():
            messages.append({'level': 'info', 'text': line.strip(), 'source': 'capture.markdown', 'line': idx})
    return messages

def first_present(*values: Any, default: Any = None) -> Any:
    for value in values:
        if value is not None:
            return value
    return default

def normalize_fields(vendor: Dict[str, Any], capture: CaptureInput, language: Optional[str]) -> Dict[str, Any]:
    manifest = vendor.get('manifest') or {}
    run_meta = vendor.get('run_meta') or {}
    build = vendor.get('build') or {}
    merged = {**run_meta, **manifest, **build}
    run_id = first_present(merged.get('run_id'), merged.get('id'), capture.capture_path.stem)
    started_at = first_present(merged.get('started_at'), merged.get('start_time'))
    finished_at = first_present(merged.get('finished_at'), merged.get('end_time'))
    exit_code = first_present(merged.get('exit_code'), vendor.get('exit_code'))
    if isinstance(exit_code, str) and re.fullmatch(r'-?[0-9]+', exit_code.strip()):
        exit_code = int(exit_code.strip())
    messages = []
    for source, text in (('stdout', vendor.get('stdout', '')), ('stderr', vendor.get('stderr', ''))):
        for idx, line in enumerate(text.splitlines(), start=1):
            if line.strip():
                level = 'error' if source == 'stderr' or re.search(r'error|failed|exception', line, re.I) else 'info'
                messages.append({'level': level, 'text': line.strip(), 'source': source, 'line': idx})
    messages.extend(parse_markdown_messages(vendor.get('markdown', '')))
    environment = first_present(merged.get('environment'), {})
    forma = first_present(merged.get('forma'), {})
    return {
        'run_id': run_id,
        'started_at': started_at,
        'finished_at': finished_at,
        'exit_code': exit_code,
        'messages': messages,
        'environment': environment if isinstance(environment, dict) else {'value': environment},
        'forma': forma if isinstance(forma, dict) else {'value': forma},
        'language': first_present(merged.get('language'), merged.get('locale'), language),
    }

def derive_status(exit_code: Optional[int], messages: List[Dict[str, Any]]) -> str:
    error_text = ' '.join(m.get('text', '') for m in messages if m.get('level') == 'error').lower()
    if exit_code == 0 and not re.search(r'error|failed|exception', error_text):
        return 'success'
    if exit_code is None and not error_text:
        return 'partial'
    return 'failed'

def collect_artifacts(capture: CaptureInput) -> List[Dict[str, Any]]:
    artifacts: List[Dict[str, Any]] = []
    seen = set()
    for path in capture.files:
        if path.name in {'result.json', 'reject.json'}:
            continue
        rel = str(path.relative_to(capture.capture_path)) if capture.is_directory else path.name
        if rel in seen:
            continue
        seen.add(rel)
        try:
            size = path.stat().st_size
        except OSError:
            size = None
        mime = 'application/json' if path.suffix.lower() == '.json' else 'text/markdown' if path.suffix.lower() == '.markdown' else 'text/plain'
        artifacts.append({'path': rel, 'mime_hint': mime, 'bytes': size})
    return artifacts

def check_out_of_scope(vendor: Dict[str, Any]) -> None:
    for key in FORBIDDEN_TOP_LEVEL:
        node = vendor
        for part in key.split('.'):
            node = node.get(part) if isinstance(node, dict) else None
        if node is True:
            raise ValueError(f'out-of-scope request embedded in capture metadata: {key}')

def emit_result(output_path: Path, payload: Dict[str, Any], pretty: bool) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, indent=2 if pretty else None, sort_keys=True)
    fd, tmp_name = tempfile.mkstemp(prefix=output_path.name + '.', dir=str(output_path.parent), text=True)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as fh:
            fh.write(text)
            fh.write(chr(10))
        os.replace(tmp_name, output_path)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise

def main(argv: Optional[List[str]] = None) -> int:
    args = parse_args(argv)
    try:
        capture_path = Path(args.capture_path).expanduser().resolve()
        capture = validate_capture(capture_path)
        if capture.is_directory and not (capture_path / 'manifest.json').is_file():
            output_path = Path(args.output_path).expanduser().resolve() if args.output_path else capture_path / 'reject.json'
            _write_reject(output_path, 'invalid capture: required file manifest.json is missing')
            print('invalid capture: required file manifest.json is missing', file=sys.stderr)
            return 2
        vendor = load_vendor_artifacts(capture, strict=args.strict)
        check_out_of_scope(vendor)
        normalized = normalize_fields(vendor, capture, args.language)
        status = derive_status(normalized.get('exit_code'), normalized.get('messages', []))
        artifacts = collect_artifacts(capture)
        payload = {
            'ok': True,
            'schema_version': SCHEMA_VERSION,
            'forma': {
                'run_id': normalized['run_id'],
                'started_at': normalized['started_at'],
                'finished_at': normalized['finished_at'],
                'exit_code': normalized['exit_code'],
                'status': status,
                'artifacts': artifacts,
                'messages': normalized['messages'],
                'environment': normalized['environment'],
                'forma': normalized['forma'],
            },
        }
        output_path = Path(args.output_path).expanduser().resolve() if args.output_path else (capture.capture_path / 'result.json' if capture.is_directory else capture.capture_path.with_suffix('.result.json'))
        emit_result(output_path, payload, pretty=args.pretty)
        return 0
    except Exception as exc:
        error_payload = {'ok': False, 'schema_version': SCHEMA_VERSION, 'error': str(exc), 'language': args.language}
        print(json.dumps(error_payload, ensure_ascii=False, sort_keys=True), file=sys.stderr)
        return 1

if __name__ == '__main__':
    raise SystemExit(main())
