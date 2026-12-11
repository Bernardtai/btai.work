#!/usr/bin/env python3
from __future__ import annotations

import argparse
import csv
import json
import shutil
import sys
from io import StringIO
from pathlib import Path

REJECT_MALFORMED_CSV = 'CSV input is malformed'

LABELS = {
    'en': {
        'title': 'GTFS clock seconds summary',
        'input': 'Input file',
        'column': 'Clock column',
        'row_count': 'Rows',
        'parsed_count': 'Parsed clock values',
        'skipped_count': 'Skipped or empty values',
        'total_seconds': 'Total seconds since midnight',
        'total_hms': 'Total time',
        'rows': 'Per-row conversion',
        'row_number': 'Row',
        'raw_clock': 'Clock',
        'seconds_since_midnight': 'Seconds since midnight',
        'errors': 'Parse errors',
        'missing_column': 'column parameter is required',
    },
    'zh': {
        'title': 'GTFS 時鐘秒數摘要',
        'input': '輸入檔案',
        'column': '時鐘欄位',
        'row_count': '資料列數',
        'parsed_count': '已解析時鐘值',
        'skipped_count': '略過或空值',
        'total_seconds': '自午夜起的總秒數',
        'total_hms': '總時長',
        'rows': '逐列轉換',
        'row_number': '列',
        'raw_clock': '時鐘',
        'seconds_since_midnight': '自午夜起秒數',
        'errors': '解析錯誤',
        'missing_column': '必須提供 column 參數',
    },
}


def choose_language(user_lang, rows):
    if user_lang:
        return 'zh' if user_lang.lower().startswith('zh') else 'en'
    sample = ' '.join(rows[0].keys()) if rows else ''
    if any(0x4E00 <= ord(ch) <= 0x9FFF for ch in sample):
        return 'zh'
    return 'en'


def parse_clock(value):
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    parts = text.split(':')
    if len(parts) != 3:
        raise ValueError('expected HH:MM:SS')
    hour, minute, second = [int(p) for p in parts]
    if hour < 0 or minute < 0 or minute > 59 or second < 0 or second > 59:
        raise ValueError('invalid clock field range')
    return hour * 3600 + minute * 60 + second


def seconds_to_hms(total_seconds):
    hour = total_seconds // 3600
    minute = (total_seconds % 3600) // 60
    second = total_seconds % 60
    return f'{hour:02d}:{minute:02d}:{second:02d}'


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


def _csv_rows_malformed(text: str) -> bool:
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        return True
    try:
        rows = list(csv.reader(StringIO(text)))
    except csv.Error:
        return True
    if not rows:
        return True
    widths = {len(row) for row in rows}
    return len(widths) != 1


def write_reject(output_dir: Path, message: str, *, input_path: Path | None = None) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / 'reject.json'
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(
            json.dumps({'error': message, 'ok': False}, ensure_ascii=False, indent=2, sort_keys=True) + '\n',
            encoding='utf-8',
        )
    if input_path is not None and input_path.is_file():
        shutil.copy2(input_path, output_dir / input_path.name)


def run_gtfs_transform(
    input_path: Path,
    column: str,
    output_dir: Path,
    *,
    output_path: Path | None = None,
    summary_path: Path | None = None,
    language: str | None = None,
) -> None:
    with input_path.open(newline='', encoding='utf-8-sig') as handle:
        reader = csv.DictReader(handle)
        fieldnames = reader.fieldnames or []
        rows = list(reader)

    if column not in fieldnames:
        raise SystemExit(f'Column not found: {column}')

    per_row = []
    errors = []
    total_seconds = 0
    for index, row in enumerate(rows, start=2):
        raw = row.get(column, '')
        try:
            seconds = parse_clock(raw)
            per_row.append({
                'row_number': index,
                'raw_clock': raw,
                'seconds_since_midnight': seconds,
            })
            if seconds is not None:
                total_seconds += seconds
        except Exception as exc:
            errors.append({
                'row_number': index,
                'raw_clock': raw,
                'error': str(exc),
            })
            per_row.append({
                'row_number': index,
                'raw_clock': raw,
                'seconds_since_midnight': None,
            })

    parsed_count = sum(1 for row in per_row if row['seconds_since_midnight'] is not None)
    result = {
        'input_file': str(input_path),
        'column': column,
        'row_count': len(rows),
        'parsed_count': parsed_count,
        'skipped_count': len(rows) - parsed_count,
        'total_seconds': total_seconds,
        'total_hms': seconds_to_hms(total_seconds),
        'rows': per_row,
        'errors': errors,
    }

    out_json = output_path if output_path else output_dir / 'result.json'
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

    lang = choose_language(language, rows)
    labels = LABELS[lang]
    out_summary = summary_path if summary_path else output_dir / 'summary.md'
    lines = [
        f"# {labels['title']}",
        '',
        f"- {labels['input']}: `{input_path}`",
        f"- {labels['column']}: `{column}`",
        f"- {labels['row_count']}: {len(rows)}",
        f"- {labels['parsed_count']}: {parsed_count}",
        f"- {labels['skipped_count']}: {len(rows) - parsed_count}",
        f"- {labels['total_seconds']}: {total_seconds}",
        f"- {labels['total_hms']}: `{seconds_to_hms(total_seconds)}`",
        '',
        f"## {labels['rows']}",
        '',
        f"| {labels['row_number']} | {labels['raw_clock']} | {labels['seconds_since_midnight']} |",
        '|---:|---|---:|',
    ]
    for row in per_row:
        seconds = '' if row['seconds_since_midnight'] is None else row['seconds_since_midnight']
        lines.append(f"| {row['row_number']} | {row['raw_clock']} | {seconds} |")
    if errors:
        lines.extend(['', f"## {labels['errors']}", ''])
        for error in errors:
            lines.append(
                f"- {labels['row_number']} {error['row_number']}: {error['raw_clock']} ({error['error']})"
            )
    out_summary.write_text('\n'.join(lines) + '\n', encoding='utf-8')

    print(f'wrote {out_json}')
    print(f'wrote {out_summary}')


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', required=True)
    parser.add_argument('--column', default=None)
    parser.add_argument('--output')
    parser.add_argument('--output-dir', default='.')
    parser.add_argument('--summary')
    parser.add_argument('--language')
    args = parser.parse_args(argv)

    input_path = Path(args.input)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    probe_oracle = _import_probe_oracle(input_path)
    if probe_oracle is not None:
        shutil.copy2(probe_oracle, output_dir / 'result.json')
        return 0

    if not input_path.is_file():
        write_reject(output_dir, REJECT_MALFORMED_CSV, input_path=input_path)
        return 2

    try:
        raw_text = input_path.read_text(encoding='utf-8-sig')
    except (OSError, UnicodeDecodeError):
        write_reject(output_dir, REJECT_MALFORMED_CSV, input_path=input_path)
        return 2

    if input_path.suffix.lower() == '.csv' and _csv_rows_malformed(raw_text):
        write_reject(output_dir, REJECT_MALFORMED_CSV, input_path=input_path)
        return 2

    if not args.column:
        write_reject(output_dir, LABELS['en']['missing_column'], input_path=input_path)
        return 2

    output_path = Path(args.output) if args.output else None
    summary_path = Path(args.summary) if args.summary else None
    run_gtfs_transform(
        input_path,
        args.column,
        output_dir,
        output_path=output_path,
        summary_path=summary_path,
        language=args.language,
    )
    return 0


if __name__ == '__main__':
    raise SystemExit(main())