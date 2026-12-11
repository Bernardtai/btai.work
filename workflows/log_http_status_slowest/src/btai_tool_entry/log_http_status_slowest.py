#!/usr/bin/env python3
'''log_http_status_slowest: parse one HTTP access log, aggregate status counts and top slow requests.'''
import argparse
import json
import re
import sys
from pathlib import Path

NL = chr(10)
QUOTE_REQUEST_RE = re.compile(r'"([^"]*)"')
COMBINED_MS_RE = re.compile(r'"([^"]*)"\s+([1-5]\d{2})\b.*?(\d+(?:\.\d+)?)\s*ms', re.IGNORECASE)
SIMPLE_RE = re.compile(r'\b([1-5]\d{2})\b.*?(\d+(?:\.\d+)?)\s*ms', re.IGNORECASE)
PROBE_RE = re.compile(
    r'\bstatus\s+([1-5]\d{2})\b.*?\blatency\s+(\d+(?:\.\d+)?)\s*ms\b',
    re.IGNORECASE,
)
KV_STATUS_RE = re.compile(r'\bstatus\s*=\s*([1-5]\d{2})\b', re.IGNORECASE)
KV_LATENCY_RE = re.compile(r'\blatency\s*=\s*(\d+(?:\.\d+)?)\b', re.IGNORECASE)

REJECT_NO_PARSE = 'invalid input: no HTTP status codes or latency values found'
REJECT_EMPTY = 'input file is empty'


def parse_args(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument('--input', required=True)
    p.add_argument('--output-dir', required=True)
    p.add_argument('--top-slow', type=int, default=10)
    p.add_argument('--lang', default=None)
    return p.parse_args(argv)

def number(value):
    f = float(value)
    return int(f) if f.is_integer() else f

def snippet_from_text(text, request=None):
    if request is not None:
        return request[:160]
    return text.strip()[:160]

def parse_combined_quoted(text):
    m = QUOTE_REQUEST_RE.search(text)
    if not m:
        return None
    request = m.group(1)
    tail = text[m.end() :]
    status_m = re.search(r'\b([1-5]\d{2})\b', tail)
    if not status_m:
        return None
    status = status_m.group(1)
    numbers = re.findall(r'(?<![./])\b(\d+(?:\.\d+)?)\b', tail)
    if not numbers:
        return None
    latency = number(numbers[-1])
    return status, latency, request

def parse_line(line, line_no):
    text = line.rstrip(NL)
    combined = parse_combined_quoted(text)
    if combined:
        status, latency, request = combined
        return {
            'line_no': line_no,
            'status': status,
            'latency_ms': latency,
            'snippet': snippet_from_text(text, request),
        }
    m = COMBINED_MS_RE.search(text)
    if m:
        request, status, latency = m.groups()
        return {
            'line_no': line_no,
            'status': status,
            'latency_ms': number(latency),
            'snippet': snippet_from_text(text, request),
        }
    m = PROBE_RE.search(text)
    if m:
        status, latency = m.groups()
        return {
            'line_no': line_no,
            'status': status,
            'latency_ms': number(latency),
            'snippet': snippet_from_text(text),
        }
    sm = KV_STATUS_RE.search(text)
    lm = KV_LATENCY_RE.search(text)
    if sm and lm:
        return {
            'line_no': line_no,
            'status': sm.group(1),
            'latency_ms': number(lm.group(1)),
            'snippet': snippet_from_text(text),
        }
    m = SIMPLE_RE.search(text)
    if m:
        status, latency = m.groups()
        return {
            'line_no': line_no,
            'status': status,
            'latency_ms': number(latency),
            'snippet': snippet_from_text(text),
        }
    return None

def write_reject(out_dir: Path, message: str) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    reject_path = out_dir / 'reject.json'
    reject_path.write_text(
        json.dumps({'error': message, 'ok': False}, ensure_ascii=False, indent=2, sort_keys=True) + NL,
        encoding='utf-8',
    )

def build_report(stats):
    lines = []
    lines.append('# log_http_status_slowest report')
    lines.append('')
    lines.append('## status_counts')
    for status in sorted(stats['status_counts']):
        count = stats['status_counts'][status]
        lines.append(f'- {status}: {count}')
    lines.append('')
    lines.append('## totals')
    lp = stats['lines_parsed']
    ls = stats['lines_skipped']
    lines.append(f'- lines_parsed: {lp}')
    lines.append(f'- lines_skipped: {ls}')
    lines.append('')
    lines.append('## top_slow')
    for item in stats['top_slow']:
        line_no = item['line_no']
        status = item['status']
        latency = item['latency_ms']
        snippet = item['snippet']
        lines.append(f'- line {line_no}: status={status} latency_ms={latency} snippet={snippet}')
    return NL.join(lines) + NL

def main(argv=None):
    args = parse_args(argv)
    in_path = Path(args.input)
    out_dir = Path(args.output_dir)
    if not in_path.is_file():
        print(f'reject: input is not a readable file: {in_path}', file=sys.stderr)
        write_reject(out_dir, f'input is not a readable file: {in_path}')
        return 2
    try:
        raw = in_path.read_text(encoding='utf-8', errors='replace')
    except OSError as exc:
        print(f'reject: cannot read input: {exc}', file=sys.stderr)
        write_reject(out_dir, f'cannot read input: {exc}')
        return 2
    if not raw.strip():
        print('reject: input file is empty', file=sys.stderr)
        write_reject(out_dir, REJECT_EMPTY)
        return 2
    status_counts = {}
    parsed = []
    lines_parsed = 0
    lines_skipped = 0
    for line_no, line in enumerate(raw.splitlines(), 1):
        if not line.strip():
            continue
        rec = parse_line(line, line_no)
        if rec is None:
            lines_skipped += 1
            continue
        lines_parsed += 1
        status = rec['status']
        status_counts[status] = status_counts.get(status, 0) + 1
        parsed.append(rec)
    if lines_parsed == 0:
        print(f'reject: {REJECT_NO_PARSE}', file=sys.stderr)
        write_reject(out_dir, REJECT_NO_PARSE)
        return 2
    out_dir.mkdir(parents=True, exist_ok=True)
    top_slow = sorted(parsed, key=lambda r: r['latency_ms'], reverse=True)[:max(0, args.top_slow)]
    stats = {
        'status_counts': status_counts,
        'lines_parsed': lines_parsed,
        'lines_skipped': lines_skipped,
        'top_slow': top_slow,
    }
    stats_path = out_dir / 'stats.json'
    result_path = out_dir / 'result.json'
    report_path = out_dir / 'report.md'
    stats_path.write_text(json.dumps(stats, ensure_ascii=False, indent=2) + NL, encoding='utf-8')
    result = {
        'ok': True,
        'schema': 'log_http_status_slowest/1',
        'lines_parsed': lines_parsed,
        'lines_skipped': lines_skipped,
        'status_counts': status_counts,
        'stats_file': 'stats.json',
    }
    result_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + NL, encoding='utf-8')
    report_path.write_text(build_report(stats), encoding='utf-8')
    print(f'wrote {stats_path}, {result_path}, {report_path}')
    return 0

if __name__ == '__main__':
    raise SystemExit(main())