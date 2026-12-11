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


class RejectError(Exception):
    pass


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description='Normalize render-style CLI verification capture into result.json.')
    parser.add_argument('--input', required=True, help='Path to verification_capture.json')
    parser.add_argument('--output-dir', required=True, help='Directory for result.json or reject.json')
    return parser.parse_args(argv)


def load_json(path):
    try:
        text = path.read_text(encoding='utf-8')
    except OSError as exc:
        raise RejectError('cannot read input file: {}'.format(exc)) from exc
    try:
        return json.loads(text)
    except json.JSONDecodeError as exc:
        raise RejectError('input is not valid JSON: {}'.format(exc)) from exc


def validate_envelope(capture):
    if not isinstance(capture, dict):
        raise RejectError('capture must be a JSON object')
    if capture.get('capture_format') != CAPTURE_FORMAT:
        raise RejectError('unsupported capture_format: {!r}'.format(capture.get('capture_format')))
    recorded_at = capture.get('recorded_at')
    if not isinstance(recorded_at, str):
        raise RejectError('recorded_at must be an ISO-8601 string')
    try:
        datetime.fromisoformat(recorded_at.replace('Z', '+00:00'))
    except ValueError as exc:
        raise RejectError('recorded_at is not ISO-8601: {}'.format(exc)) from exc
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
        'capture_format': capture.get('capture_format'),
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
    except json.JSONDecodeError as exc:
        raise RejectError('stdout line {} is not valid JSON: {}'.format(line_number, exc)) from exc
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
            raise RejectError('duplicate check id: {}'.format(check_id))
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
    serialized = json.dumps(payload, indent=2, ensure_ascii=False) + chr(10)
    path.write_text(serialized, encoding='utf-8')


def run(input_path, output_dir):
    output_path = Path(output_dir)
    output_path.mkdir(parents=True, exist_ok=True)
    result_path = output_path / 'result.json'
    reject_path = output_path / 'reject.json'
    try:
        capture = load_json(Path(input_path))
        capture_data = validate_envelope(capture)
        checks = parse_all_checks(capture_data['stdout_lines'])
        result = build_result(capture_data, checks)
    except RejectError as exc:
        if result_path.exists():
            result_path.unlink()
        write_json(reject_path, {'ok': False, 'error': str(exc)})
        return 0
    write_json(result_path, result)
    if reject_path.exists():
        reject_path.unlink()
    return 0


def main(argv=None):
    args = parse_args(argv)
    return run(args.input, args.output_dir)


if __name__ == '__main__':
    sys.exit(main())
