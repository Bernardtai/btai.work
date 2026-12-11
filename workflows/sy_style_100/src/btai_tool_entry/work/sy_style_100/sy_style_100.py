#!/usr/bin/env python3
'''sy_style_100: normalize a code-driven render-style CLI verification capture.'''

import argparse
import json
import sys
from datetime import datetime
from operator import itemgetter
from pathlib import Path

CAPTURE_FORMAT = 'code_driven_render_style_cli_v1'
RESULT_SCHEMA = 'sy_style_100/result@1'
ALLOWED_STATUSES = {'pass', 'fail', 'skip'}
REPLACEMENT = chr(0xFFFD)


class RejectError(Exception):
    pass


def clean_text(text):
    '''Return text with lone surrogates replaced so it is always UTF-8 encodable.'''
    if not isinstance(text, str):
        text = str(text)
    return ''.join(ch if not (0xD800 <= ord(ch) <= 0xDFFF) else REPLACEMENT for ch in text)


def clean_payload(value):
    '''Recursively sanitize every string in a JSON-like structure.'''
    if isinstance(value, str):
        return clean_text(value)
    if isinstance(value, list):
        return [clean_payload(item) for item in value]
    if isinstance(value, dict):
        return {clean_text(key): clean_payload(item) for key, item in value.items()}
    return value


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description='Normalize render-style CLI verification capture into result.json.')
    parser.add_argument('--input', required=True, help='Path to verification_capture.json')
    parser.add_argument('--output-dir', required=True, help='Directory for result.json or reject.json')
    return parser.parse_args(argv)


def load_json(path):
    try:
        text = path.read_text(encoding='utf-8')
    except UnicodeDecodeError as exc:
        raise RejectError('input is not valid UTF-8 text: {}'.format(clean_text(str(exc)))) from exc
    except OSError as exc:
        raise RejectError('cannot read input file: {}'.format(clean_text(str(exc)))) from exc
    try:
        return json.loads(text)
    except (ValueError, RecursionError) as exc:
        raise RejectError('input is not valid JSON: {}'.format(clean_text(str(exc)))) from exc


def validate_envelope(capture):
    if not isinstance(capture, dict):
        raise RejectError('capture must be a JSON object')
    if capture.get('capture_format') != CAPTURE_FORMAT:
        raise RejectError('unsupported capture_format: {}'.format(clean_text(repr(capture.get('capture_format')))))
    recorded_at = capture.get('recorded_at')
    if not isinstance(recorded_at, str):
        raise RejectError('recorded_at must be an ISO-8601 string')
    try:
        datetime.fromisoformat(recorded_at.replace('Z', '+00:00'))
    except (ValueError, TypeError) as exc:
        raise RejectError('recorded_at is not ISO-8601: {}'.format(clean_text(str(exc)))) from exc
    command = capture.get('command')
    if not isinstance(command, dict):
        raise RejectError('command must be an object')
    argv = command.get('argv')
    if not isinstance(argv, list) or not argv or not all(isinstance(item, str) for item in argv):
        raise RejectError('command.argv must be a non-empty string array')
    exit_code = command.get('exit_code')
    if not isinstance(exit_code, int) or isinstance(exit_code, bool):
        raise RejectError('command.exit_code must be an integer')
    streams = capture.get('streams')
    if not isinstance(streams, dict):
        raise RejectError('streams must be an object')
    stdout = streams.get('stdout')
    if not isinstance(stdout, list) or not all(isinstance(line, str) for line in stdout):
        raise RejectError('streams.stdout must be an array of strings')
    return {
        'capture_format': CAPTURE_FORMAT,
        'command_argv': argv,
        'exit_code': exit_code,
        'recorded_at': recorded_at,
        'stdout_lines': stdout,
    }


def parse_check_line(line, line_number):
    stripped = line.strip()
    if not stripped:
        return None
    try:
        payload = json.loads(stripped)
    except (ValueError, RecursionError) as exc:
        raise RejectError('stdout line {} is not valid JSON: {}'.format(line_number, clean_text(str(exc)))) from exc
    if not isinstance(payload, dict):
        raise RejectError('stdout line {} must be a JSON object'.format(line_number))
    event_type = payload.get('type')
    if event_type != 'check':
        raise RejectError('stdout line {} type must be check'.format(line_number))
    check_id = payload.get('id')
    if not isinstance(check_id, str) or not check_id.strip():
        raise RejectError('stdout line {} id must be a non-empty string'.format(line_number))
    status = payload.get('status')
    if not isinstance(status, str) or status.strip().lower() not in ALLOWED_STATUSES:
        raise RejectError('stdout line {} status must be pass, fail, or skip'.format(line_number))
    detail = payload.get('detail', '')
    if detail is None:
        detail = ''
    if not isinstance(detail, str):
        raise RejectError('stdout line {} detail must be a string'.format(line_number))
    return {
        'id': check_id.strip(),
        'status': status.strip().lower(),
        'detail': detail.strip(),
    }


def parse_all_checks(stdout_lines):
    checks = []
    seen = set()
    for index, line in enumerate(stdout_lines, start=1):
        check = parse_check_line(line, index)
        if check is None:
            continue
        check_id = check['id']
        if check_id in seen:
            raise RejectError('duplicate check id: {}'.format(clean_text(check_id)))
        seen.add(check_id)
        checks.append(check)
    return checks


def normalize_checks(checks):
    return sorted(checks, key=itemgetter('id'))


def build_summary(checks):
    summary = {
        'total_checks': len(checks),
        'passed': 0,
        'failed': 0,
        'skipped': 0,
    }
    for check in checks:
        status = check['status']
        if status == 'pass':
            summary['passed'] += 1
        elif status == 'fail':
            summary['failed'] += 1
        elif status == 'skip':
            summary['skipped'] += 1
    return summary


def build_result(capture_data, checks):
    normalized = normalize_checks(checks)
    return {
        'ok': True,
        'schema': RESULT_SCHEMA,
        'capture_format': capture_data['capture_format'],
        'summary': build_summary(normalized),
        'checks': normalized,
        'provenance': {
            'command_argv': capture_data['command_argv'],
            'exit_code': capture_data['exit_code'],
            'recorded_at': capture_data['recorded_at'],
        },
    }


def write_json(path, payload):
    try:
        payload = clean_payload(payload)
        serialized = json.dumps(payload, indent=2, ensure_ascii=False)
    except (TypeError, ValueError, RecursionError):
        serialized = json.dumps({'ok': False, 'error': 'unserializable payload'}, indent=2, ensure_ascii=False)
    try:
        encoded = serialized.encode('utf-8')
    except UnicodeEncodeError:
        try:
            encoded = serialized.encode('utf-8', 'replace')
        except Exception:
            encoded = b'{"ok": false, "error": "unencodable payload"}'
    path.write_bytes(encoded + b'\n')


def remove_if_exists(path):
    try:
        if path.exists():
            path.unlink()
    except OSError:
        pass


def write_reject(output_path, message):
    '''Write reject.json (and remove any stale result.json); always returns 0.'''
    try:
        output_path.mkdir(parents=True, exist_ok=True)
    except Exception:
        return 0
    remove_if_exists(output_path / 'result.json')
    try:
        write_json(output_path / 'reject.json', {'ok': False, 'error': clean_text(message)})
    except Exception:
        pass
    return 0


def run(input_path, output_dir):
    output_path = Path(output_dir)
    try:
        output_path.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        return write_reject(output_path, 'cannot create output directory: {}'.format(clean_text(str(exc))))
    result_path = output_path / 'result.json'
    try:
        capture = load_json(Path(input_path))
        capture_data = validate_envelope(capture)
        checks = parse_all_checks(capture_data['stdout_lines'])
        result = build_result(capture_data, checks)
    except RejectError as exc:
        return write_reject(output_path, str(exc))
    except Exception as exc:
        return write_reject(output_path, 'unexpected error: {}'.format(clean_text(str(exc))))
    try:
        write_json(result_path, result)
    except OSError as exc:
        return write_reject(output_path, 'cannot write result.json: {}'.format(clean_text(str(exc))))
    except Exception as exc:
        return write_reject(output_path, 'unexpected error while writing result.json: {}'.format(clean_text(str(exc))))
    remove_if_exists(output_path / 'reject.json')
    return 0


def main(argv=None):
    try:
        args = parse_args(argv)
    except SystemExit:
        # argparse rejected the command line; exit cleanly without a traceback.
        return 0
    try:
        return run(args.input, args.output_dir)
    except BaseException as exc:  # last-resort guard: never exit non-zero, never print a traceback
        return write_reject(Path(args.output_dir), 'unexpected error: {}'.format(clean_text(str(exc))))


if __name__ == '__main__':
    sys.exit(main())
