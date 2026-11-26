#!/usr/bin/env python3
'''backtest_assumption_sheet generator.

Planning-only first version. Reads a single backtest_assumptions.json,
validates required assumptions, and emits assumptions.json + assumption_checklist.html
+ result.json on success, or reject.json on failure.

No backtest metrics are computed.
'''
from __future__ import annotations

import argparse
import html
import json
from pathlib import Path
from typing import Any

SCHEMA = 'btai-backtest-assumptions/1'
REQUIRED_SECTIONS = ['fees', 'slippage', 'funding', 'kline', 'execution']

LABELS = {
    'zh-Hant': {
        'title': '回測假設檢查表',
        'section': '類別',
        'status': '狀態',
        'value': '摘要值',
        'pass': '通過',
        'fail': '失敗',
        'ok': '必填假設齊備且合法。',
    },
    'en': {
        'title': 'Backtest Assumption Checklist',
        'section': 'Section',
        'status': 'Status',
        'value': 'Summary',
        'pass': 'Pass',
        'fail': 'Fail',
        'ok': 'Required assumptions are present and valid.',
    },
}

def detect_lang(data: dict[str, Any], explicit: str | None = None) -> str:
    if explicit:
        return explicit
    lang = data.get('language') or data.get('locale')
    if isinstance(lang, str) and lang:
        return lang
    return 'zh-Hant'

def t(lang: str, key: str) -> str:
    table = LABELS.get(lang) or LABELS['en']
    return table.get(key, key)

def validate(data: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    if data.get('schema') != SCHEMA:
        errors.append('schema must be ' + SCHEMA)
    for section in REQUIRED_SECTIONS:
        if section not in data:
            errors.append('missing required field: ' + section)
    fees = data.get('fees')
    if isinstance(fees, dict):
        if not any(k in fees for k in ('taker_bps', 'maker_bps', 'taker', 'maker', 'fee_bps')):
            errors.append('fees must contain maker/taker or equivalent fee fields')
    elif 'fees' in data:
        errors.append('fees must be an object')
    slippage = data.get('slippage')
    if isinstance(slippage, dict):
        if 'model' not in slippage:
            errors.append('slippage.model is required')
        if 'model' in slippage and not isinstance(slippage['model'], str):
            errors.append('slippage.model must be a string')
    elif 'slippage' in data:
        errors.append('slippage must be an object')
    funding = data.get('funding')
    if isinstance(funding, dict):
        if 'enabled' not in funding:
            errors.append('funding.enabled is required')
        if funding.get('enabled') is True and 'interval_hours' not in funding:
            errors.append('funding.interval_hours is required when funding.enabled is true')
        if funding.get('enabled') is not None and not isinstance(funding.get('enabled'), bool):
            errors.append('funding.enabled must be boolean')
    elif 'funding' in data:
        errors.append('funding must be an object')
    kline = data.get('kline')
    if isinstance(kline, dict):
        if 'interval' not in kline:
            errors.append('kline.interval is required')
        elif not isinstance(kline['interval'], str) or not kline['interval'][0].isdigit():
            errors.append('kline.interval must look like 1m, 1h, 4h, 1d')
    elif 'kline' in data:
        errors.append('kline must be an object')
    execution = data.get('execution')
    if isinstance(execution, dict):
        if 'order_type' not in execution:
            errors.append('execution.order_type is required')
        elif not isinstance(execution['order_type'], str):
            errors.append('execution.order_type must be a string')
    elif 'execution' in data:
        errors.append('execution must be an object')
    return errors

def summarize(value: Any) -> str:
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False, sort_keys=True)
    return str(value)

def build_rows(data: dict[str, Any]) -> list[dict[str, str]]:
    rows = []
    for section in REQUIRED_SECTIONS:
        present = section in data
        rows.append({
            'section': section,
            'status': 'pass' if present else 'fail',
            'value': summarize(data.get(section, '')),
        })
    return rows

def render_html(data: dict[str, Any], lang: str, output_path: Path) -> None:
    rows = build_rows(data)
    trs = []
    for row in rows:
        status = t(lang, 'pass') if row['status'] == 'pass' else t(lang, 'fail')
        trs.append(
            '<tr>'
            f"<td>{html.escape(row['section'])}</td>"
            f"<td>{html.escape(status)}</td>"
            f"<td><code>{html.escape(row['value'])}</code></td>"
            '</tr>'
        )
    doc = f'''<!doctype html>
<html lang="{html.escape(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(t(lang, 'title'))}</title>
<link rel="stylesheet" href="https://btai.work/sheet.css">
</head>
<body>
<main class="sheet">
<h1>{html.escape(t(lang, 'title'))}</h1>
<p>{html.escape(t(lang, 'ok'))}</p>
<table>
<thead><tr><th>{html.escape(t(lang, 'section'))}</th><th>{html.escape(t(lang, 'status'))}</th><th>{html.escape(t(lang, 'value'))}</th></tr></thead>
<tbody>
{''.join(trs)}
</tbody>
</table>
</main>
</body>
</html>'''
    output_path.write_text(doc, encoding='utf-8')

def write_reject(out_dir: Path, error: str) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    reject_path = out_dir / 'reject.json'
    for name in ('assumptions.json', 'assumption_checklist.html', 'result.json'):
        (out_dir / name).unlink(missing_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, error, ok=False)
    except ImportError:
        reject_path.write_text(
            json.dumps({'error': error, 'ok': False}, ensure_ascii=False, indent=2, sort_keys=True) + '\n',
            encoding='utf-8',
        )


def main() -> int:
    parser = argparse.ArgumentParser(description='Validate backtest assumptions.')
    parser.add_argument('--input', required=True, help='Path to backtest_assumptions.json')
    parser.add_argument('--output-dir', required=True, help='Directory for artifacts')
    parser.add_argument('--language', default=None, help='Optional UI language tag')
    args = parser.parse_args()

    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    input_path = Path(args.input)

    try:
        data = json.loads(input_path.read_text(encoding='utf-8'))
    except Exception as exc:
        write_reject(out_dir, 'input JSON parse failed: ' + str(exc))
        return 0

    if not isinstance(data, dict):
        write_reject(out_dir, 'input root must be an object')
        return 0

    errors = validate(data)
    if errors:
        write_reject(out_dir, errors[0])
        return 0

    lang = detect_lang(data, args.language)
    (out_dir / 'assumptions.json').write_text(json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True), encoding='utf-8')
    render_html(data, lang, out_dir / 'assumption_checklist.html')
    result = {
        'ok': True,
        'artifacts': ['assumptions.json', 'assumption_checklist.html'],
        'performance_emitted': False,
        'summary': 'all required backtest cost and execution assumptions present',
    }
    (out_dir / 'result.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
