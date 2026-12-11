#!/usr/bin/env python3
'''Offline normalizer for Forma-3D headless build capture runs.

Reads only inside the provided capture root or single .markdown capture file.
Never uses the network and never reads a sibling result.json / reject.json.
Every failure path - including argparse usage errors - lands a reject.json and
exits with code 1, so a crash can never surface as "no output".
'''
from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

SCHEMA_VERSION = '1.0.0'
FORBIDDEN_TOP_LEVEL = ('features.on_demand', 'llm.openrouter')
SIBLING_EXCLUDES = {'result.json', 'reject.json'}
MISSING_MANIFEST_CODE = 'missing_manifest'
GENERIC_REJECT_CODE = 'invalid_capture'
OUT_OF_SCOPE_CODE = 'out_of_scope'
STRICT_ALLOWED_KEYS = {
    'run_id', 'started_at', 'finished_at', 'exit_code', 'status', 'artifacts',
    'messages', 'environment', 'forma', 'features', 'llm',
}


class RejectError(ValueError):
    '''Validation failure carrying an explicit machine-readable reject code.'''

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


class RejectingArgumentParser(argparse.ArgumentParser):
    '''Usage errors raise RejectError (reject.json + exit 1) instead of argparse's exit code 2.'''

    def error(self, message: str) -> None:  # type: ignore[override]
        raise RejectError(GENERIC_REJECT_CODE, f'argument error: {message}')


@dataclass
class CaptureInput:
    capture_path: Path
    is_directory: bool
    files: List[Path] = field(default_factory=list)


def parse_args(argv: Optional[List[str]] = None) -> argparse.Namespace:
    parser = RejectingArgumentParser(description='Normalize a Forma-3D headless build capture into canonical JSON.')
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
        raise RejectError(GENERIC_REJECT_CODE, 'no capture given: pass the capture path positionally or via --capture-dir/--capture-path')
    return args


def resolve_output_path(args: argparse.Namespace, capture_path: Path) -> Path:
    if args.output_path:
        return Path(args.output_path)
    if capture_path.is_dir():
        return capture_path / 'result.json'
    return capture_path.parent / 'result.json'


def _dump_json(payload: Dict[str, Any], pretty: bool) -> str:
    return json.dumps(payload, ensure_ascii=False, sort_keys=False, indent=2 if pretty else None) + '\n'


def _write_result(output_path: Path, payload: Dict[str, Any], pretty: bool) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(_dump_json(payload, pretty), encoding='utf-8')


def _write_reject(output_path: Optional[Path], code: str, message: str, language: Optional[str]) -> None:
    reject_path = output_path.with_name('reject.json') if output_path is not None else Path('reject.json')
    reject_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {'code': code, 'message': message, 'language': language}
    reject_path.write_text(json.dumps(payload, ensure_ascii=False, sort_keys=False, indent=2) + '\n', encoding='utf-8')


def validate_capture(capture_path: Path) -> CaptureInput:
    if not capture_path.exists():
        raise RejectError(GENERIC_REJECT_CODE, f'capture path does not exist: {capture_path}')
    if capture_path.is_dir():
        files = sorted(p for p in capture_path.rglob('*') if p.is_file() and p.name not in SIBLING_EXCLUDES)
        if not files:
            raise RejectError(GENERIC_REJECT_CODE, 'capture directory is empty')
        return CaptureInput(capture_path=capture_path, is_directory=True, files=files)
    if capture_path.suffix.lower() != '.markdown':
        raise RejectError(GENERIC_REJECT_CODE, 'capture file must have .markdown extension')
    return CaptureInput(capture_path=capture_path, is_directory=False, files=[capture_path])


def read_text(path: Path) -> str:
    return path.read_text(encoding='utf-8', errors='replace')


def load_json_if_exists(path: Path) -> Optional[Any]:
    if not path.exists() or path.name in SIBLING_EXCLUDES:
        return None
    try:
        return json.loads(read_text(path))
    except json.JSONDecodeError as exc:
        raise RejectError(GENERIC_REJECT_CODE, f'corrupt JSON in {path.name}: {exc}') from exc


def load_vendor_artifacts(capture: CaptureInput, strict: bool) -> Dict[str, Any]:
    data: Dict[str, Any] = {'manifest': None, 'run_meta': None, 'build': None, 'stdout': '', 'stderr': '', 'exit_code': None, 'markdown': ''}
    manifest_found = False
    for path in capture.files:
        name = path.name.lower()
        if name == 'manifest.json':
            manifest_found = True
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
                unknown = set(obj) - STRICT_ALLOWED_KEYS
                if unknown:
                    raise RejectError(GENERIC_REJECT_CODE, f'unknown top-level keys in {key}: {sorted(unknown)}')
    if capture.is_directory and not manifest_found:
        raise RejectError(MISSING_MANIFEST_CODE, 'capture directory is missing the required manifest.json')
    if not any([data['manifest'], data['run_meta'], data['build'], data['stdout'], data['stderr'], data['markdown']]):
        raise RejectError(GENERIC_REJECT_CODE, 'no recognized capture artifacts found')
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


def merged_metadata(vendor: Dict[str, Any]) -> Dict[str, Any]:
    merged: Dict[str, Any] = {}
    for key in ('run_meta', 'manifest', 'build'):
        obj = vendor.get(key)
        if isinstance(obj, dict):
            merged.update(obj)
    return merged


def check_out_of_scope(vendor: Dict[str, Any]) -> None:
    merged = merged_metadata(vendor)
    enabled = []
    for dotted in FORBIDDEN_TOP_LEVEL:
        section, key = dotted.split('.', 1)
        obj = merged.get(section)
        if isinstance(obj, dict) and obj.get(key):
            enabled.append(dotted)
    if enabled:
        raise RejectError(OUT_OF_SCOPE_CODE, 'out-of-scope features enabled: ' + ', '.join(enabled))


def normalize_fields(vendor: Dict[str, Any], capture: CaptureInput, language: Optional[str]) -> Dict[str, Any]:
    merged = merged_metadata(vendor)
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
        if path.name in SIBLING_EXCLUDES:
            continue
        rel = path.relative_to(capture.capture_path).as_posix() if capture.is_directory else path.name
        if rel in seen:
            continue
        seen.add(rel)
        try:
            size = path.stat().st_size
        except OSError:
            size = None
        suffix = path.suffix.lower()
        if suffix == '.json':
            mime = 'application/json'
        elif suffix in {'.log', '.txt'}:
            mime = 'text/plain'
        elif suffix in {'.markdown', '.md'}:
            mime = 'text/markdown'
        else:
            mime = 'application/octet-stream'
        artifacts.append({'path': rel, 'size': size, 'mime': mime})
    return artifacts


def build_result_payload(vendor: Dict[str, Any], capture: CaptureInput, language: Optional[str]) -> Dict[str, Any]:
    check_out_of_scope(vendor)
    fields = normalize_fields(vendor, capture, language)
    status = derive_status(fields['exit_code'], fields['messages'])
    return {
        'schema_version': SCHEMA_VERSION,
        'run_id': fields['run_id'],
        'started_at': fields['started_at'],
        'finished_at': fields['finished_at'],
        'exit_code': fields['exit_code'],
        'status': status,
        'messages': fields['messages'],
        'environment': fields['environment'],
        'forma': fields['forma'],
        'artifacts': collect_artifacts(capture),
        'language': fields['language'],
    }


def _flag_value(argv: List[str], flag: str) -> Optional[str]:
    for idx, tok in enumerate(argv):
        if tok == flag and idx + 1 < len(argv):
            return argv[idx + 1]
        if tok.startswith(flag + '='):
            return tok.split('=', 1)[1]
    return None


def main(argv: Optional[List[str]] = None) -> int:
    if argv is None:
        argv = sys.argv[1:]
    try:
        args = parse_args(argv)
    except RejectError as err:
        output_flag = _flag_value(list(argv), '--output')
        _write_reject(Path(output_flag) if output_flag else None, err.code, str(err), _flag_value(list(argv), '--language'))
        return 1
    language = args.language
    output_path: Optional[Path] = None
    try:
        capture_path = Path(args.capture_path)
        output_path = resolve_output_path(args, capture_path)
        capture = validate_capture(capture_path)
        vendor = load_vendor_artifacts(capture, args.strict)
        payload = build_result_payload(vendor, capture, language)
        _write_result(output_path, payload, args.pretty)
        return 0
    except RejectError as err:
        _write_reject(output_path, err.code, str(err), language)
        return 1
    except Exception as err:  # unexpected internal failure must still land reject.json
        _write_reject(output_path, GENERIC_REJECT_CODE, f'internal error: {err}', language)
        return 1


if __name__ == '__main__':
    sys.exit(main())
