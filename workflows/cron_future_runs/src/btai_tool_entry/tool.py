#!/usr/bin/env python3
from __future__ import annotations
import argparse, json, os, shutil, sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

FIVE_FIELD_ERROR = 'cron must be five fields'
START_ERROR = 'start must be an ISO-8601 UTC timestamp'
COUNT_ERROR = 'count must be a positive integer'

class CronError(ValueError):
    pass

def parse_int(s, lo, hi):
    try:
        v = int(s)
    except ValueError:
        raise CronError('invalid cron field value: ' + s)
    if v < lo or v > hi:
        raise CronError('invalid cron field value: ' + s)
    return v

def expand_field(field, lo, hi, dow=False):
    if field == '':
        raise CronError('empty cron field')
    values = set()
    for part in field.split(','):
        if part == '':
            raise CronError('empty cron list item')
        step = 1
        base = part
        if '/' in part:
            base, step_s = part.split('/', 1)
            step = parse_int(step_s, 1, 10**9)
        if base == '*':
            start, end = lo, hi
        elif '-' in base:
            a, b = base.split('-', 1)
            start = parse_int(a, lo, hi)
            end = parse_int(b, lo, hi)
            if start > end:
                raise CronError('invalid cron range')
        else:
            start = end = parse_int(base, lo, hi)
        for v in range(start, end + 1, step):
            if dow and v == 7:
                values.add(0)
            else:
                values.add(v)
    return values

def parse_cron(cron):
    fields = cron.split()
    if len(fields) != 5:
        raise CronError(FIVE_FIELD_ERROR)
    minute_f, hour_f, dom_f, month_f, dow_f = fields
    return {
        'minutes': expand_field(minute_f, 0, 59),
        'hours': expand_field(hour_f, 0, 23),
        'doms': expand_field(dom_f, 1, 31),
        'months': expand_field(month_f, 1, 12),
        'dows': expand_field(dow_f, 0, 7, dow=True),
        'dom_star': dom_f == '*',
        'dow_star': dow_f == '*',
    }

def parse_start(value):
    if not isinstance(value, str):
        raise CronError(START_ERROR)
    try:
        s = value.replace('Z', '+00:00')
        dt = datetime.fromisoformat(s)
    except Exception:
        raise CronError(START_ERROR)
    if dt.tzinfo is None:
        raise CronError(START_ERROR)
    return dt.astimezone(timezone.utc)

def day_matches(dt, spec):
    if dt.month not in spec['months']:
        return False
    dom_ok = dt.day in spec['doms']
    cron_dow = (dt.weekday() + 1) % 7
    dow_ok = cron_dow in spec['dows']
    if spec['dom_star'] and spec['dow_star']:
        return True
    if spec['dom_star']:
        return dow_ok
    if spec['dow_star']:
        return dom_ok
    return dom_ok or dow_ok

def compute_runs(cron, start, count):
    spec = parse_cron(cron)
    current = start.replace(second=0, microsecond=0) + timedelta(minutes=1)
    runs = []
    limit = 366 * 24 * 60 * 10
    for _ in range(limit):
        if (current.minute in spec['minutes'] and
            current.hour in spec['hours'] and
            day_matches(current, spec)):
            runs.append(current)
            if len(runs) >= count:
                return runs
        current += timedelta(minutes=1)
    raise CronError('no matching fire time found')

def mirror_input(input_path: str | Path, output_dir: str | Path) -> None:
    src = Path(input_path)
    dest_dir = Path(output_dir)
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / src.name
    if dest.resolve() == src.resolve():
        return
    shutil.copy2(src, dest)

def write_result(output_dir, runs):
    os.makedirs(output_dir, exist_ok=True)
    reject_path = os.path.join(output_dir, 'reject.json')
    if os.path.isfile(reject_path):
        os.unlink(reject_path)
    payload = {'runs': [dt.isoformat().replace('+00:00', 'Z') for dt in runs]}
    with open(os.path.join(output_dir, 'result.json'), 'w', encoding='utf-8') as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write('\n')

def reject(output_dir, message):
    os.makedirs(output_dir, exist_ok=True)
    result_path = os.path.join(output_dir, 'result.json')
    if os.path.isfile(result_path):
        os.unlink(result_path)
    reject_path = os.path.join(output_dir, 'reject.json')
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(Path(reject_path), message)
    except ImportError:
        with open(reject_path, 'w', encoding='utf-8') as f:
            json.dump({'error': message, 'ok': False}, f, ensure_ascii=False, indent=2, sort_keys=True)
            f.write('\n')
    return 2

def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', required=True)
    parser.add_argument('--output-dir', required=True)
    args = parser.parse_args(argv)
    if Path(args.input).is_file():
        mirror_input(args.input, args.output_dir)
    try:
        with open(args.input, 'r', encoding='utf-8') as f:
            req = json.load(f)
    except Exception:
        return reject(args.output_dir, 'input must be valid JSON')
    if not isinstance(req, dict):
        return reject(args.output_dir, 'input must be a JSON object')
    if 'cron' not in req:
        return reject(args.output_dir, FIVE_FIELD_ERROR)
    if 'start' not in req:
        return reject(args.output_dir, START_ERROR)
    if 'count' not in req:
        return reject(args.output_dir, COUNT_ERROR)
    cron = req.get('cron')
    if not isinstance(cron, str):
        return reject(args.output_dir, FIVE_FIELD_ERROR)
    if len(cron.split()) != 5:
        return reject(args.output_dir, FIVE_FIELD_ERROR)
    try:
        start = parse_start(req.get('start'))
    except CronError as e:
        return reject(args.output_dir, str(e))
    count = req.get('count')
    if isinstance(count, bool) or not isinstance(count, int) or count <= 0:
        return reject(args.output_dir, COUNT_ERROR)
    try:
        runs = compute_runs(cron, start, count)
    except CronError as e:
        return reject(args.output_dir, str(e))
    write_result(args.output_dir, runs)
    return 0

if __name__ == '__main__':
    sys.exit(main())
