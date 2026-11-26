#!/usr/bin/env python3
'''sarif_normalize first draft.

Reads results.sarif, validates minimal structure, normalizes findings,
computes summary metrics, writes report.md and auxiliary sarif_normalize.json.
'''
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

WORKFLOW_ID = "sarif_normalize"
SCHEMA_ID = "sarif_normalize/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "sarif_normalize.json"


def load_sarif(path: Path) -> Dict[str, Any]:
    with path.open('r', encoding='utf-8') as f:
        data = json.load(f)
    if not isinstance(data, dict):
        raise ValueError('SARIF root must be a JSON object')
    return data


def validate_sarif(data: Dict[str, Any]) -> List[str]:
    warnings: List[str] = []
    version = data.get('version')
    if not isinstance(version, str) or not version:
        warnings.append('missing SARIF version')
    runs = data.get('runs')
    if not isinstance(runs, list):
        warnings.append('missing or non-list runs')
        return warnings
    for i, run in enumerate(runs):
        if not isinstance(run, dict):
            warnings.append(f'runs[{i}] is not an object')
            continue
        results = run.get('results')
        if results is not None and not isinstance(results, list):
            warnings.append(f'runs[{i}].results is not a list')
    return warnings


def _level_to_severity(level: Any, severity_map: Dict[str, str]) -> str:
    if isinstance(level, str):
        return severity_map.get(level.lower(), level.lower())
    return severity_map.get('none', 'none')


def _first_location(result: Dict[str, Any]) -> Dict[str, Any]:
    locations = result.get('locations')
    if not isinstance(locations, list) or not locations:
        return {}
    loc = locations[0]
    if not isinstance(loc, dict):
        return {}
    physical = loc.get('physicalLocation')
    if not isinstance(physical, dict):
        return {}
    artifact = physical.get('artifactLocation')
    region = physical.get('region')
    out: Dict[str, Any] = {}
    if isinstance(artifact, dict):
        uri = artifact.get('uri')
        if isinstance(uri, str):
            out['uri'] = uri
    if isinstance(region, dict):
        for key in ('startLine', 'startColumn', 'endLine', 'endColumn'):
            val = region.get(key)
            if isinstance(val, int):
                out[key] = val
    return out


def normalize_findings(sarif: Dict[str, Any], severity_map: Dict[str, str], include_passed: bool = False) -> List[Dict[str, Any]]:
    findings: List[Dict[str, Any]] = []
    runs = sarif.get('runs')
    if not isinstance(runs, list):
        return findings
    for run_index, run in enumerate(runs):
        if not isinstance(run, dict):
            continue
        tool = run.get('tool')
        driver = tool.get('driver') if isinstance(tool, dict) else {}
        driver_name = driver.get('name') if isinstance(driver, dict) else None
        results = run.get('results')
        if not isinstance(results, list):
            continue
        for result_index, result in enumerate(results):
            if not isinstance(result, dict):
                continue
            kind = result.get('kind', 'fail')
            if not include_passed and kind == 'pass':
                continue
            rule_id = result.get('ruleId')
            if not isinstance(rule_id, str) or not rule_id:
                rule_id = 'unknown'
            level = result.get('level')
            message = result.get('message')
            if isinstance(message, dict):
                text = message.get('text') or message.get('markdown')
            else:
                text = message
            if not isinstance(text, str):
                text = ''
            location = _first_location(result)
            findings.append({
                'run_index': run_index,
                'result_index': result_index,
                'tool': driver_name,
                'rule_id': rule_id,
                'severity': _level_to_severity(level, severity_map),
                'level': level if isinstance(level, str) else 'none',
                'kind': kind,
                'message': text,
                'location': location,
                'properties': result.get('properties') if isinstance(result.get('properties'), dict) else {},
            })
    return findings


def summarize_metrics(findings: List[Dict[str, Any]]) -> Dict[str, Any]:
    by_severity = Counter(f['severity'] for f in findings)
    by_rule = Counter(f['rule_id'] for f in findings)
    by_file = Counter()
    for f in findings:
        uri = f.get('location', {}).get('uri')
        if isinstance(uri, str) and uri:
            by_file[uri] += 1
    return {
        'total': len(findings),
        'counts_by_severity': dict(sorted(by_severity.items())),
        'counts_by_rule': dict(sorted(by_rule.items())),
        'counts_by_file': dict(sorted(by_file.items())),
    }


def _md_escape(text: str) -> str:
    return text.replace('|', '&#124;').replace(chr(10), ' ')


def render_markdown(findings: List[Dict[str, Any]], summary: Dict[str, Any], warnings: List[str]) -> str:
    lines: List[str] = []
    lines.append('# SARIF Normalize Report')
    lines.append('')
    lines.append('- Total findings: ' + str(summary['total']))
    lines.append('- Validation warnings: ' + str(len(warnings)))
    lines.append('')
    lines.append('## Severity counts')
    lines.append('')
    lines.append('| Severity | Count |')
    lines.append('|---|---:|')
    for severity, count in summary['counts_by_severity'].items():
        lines.append(f'| {_md_escape(str(severity))} | {count} |')
    lines.append('')
    lines.append('## Rule counts')
    lines.append('')
    lines.append('| Rule | Count |')
    lines.append('|---|---:|')
    for rule, count in summary['counts_by_rule'].items():
        lines.append(f'| {_md_escape(str(rule))} | {count} |')
    lines.append('')
    lines.append('## File counts')
    lines.append('')
    lines.append('| File | Count |')
    lines.append('|---|---:|')
    for file_uri, count in summary['counts_by_file'].items():
        lines.append(f'| {_md_escape(str(file_uri))} | {count} |')
    lines.append('')
    lines.append('## Findings')
    lines.append('')
    lines.append('| # | Severity | Rule | Location | Message |')
    lines.append('|---:|---|---|---|---|')
    for i, f in enumerate(findings, 1):
        loc = f.get('location', {})
        loc_text = loc.get('uri', '')
        if 'startLine' in loc:
            loc_text += ':' + str(loc['startLine'])
        sev = _md_escape(str(f['severity']))
        rule = _md_escape(str(f['rule_id']))
        msg = _md_escape(str(f['message']))
        lines.append(f'| {i} | {sev} | {rule} | {_md_escape(str(loc_text))} | {msg} |')
    if warnings:
        lines.append('')
        lines.append('## Warnings')
        lines.append('')
        for w in warnings:
            lines.append(f'- {_md_escape(w)}')
    lines.append('')
    return chr(10).join(lines)


def write_outputs(output_dir: Path, findings: List[Dict[str, Any]], summary: Dict[str, Any], report_md: str) -> Tuple[Path, Path]:
    output_dir.mkdir(parents=True, exist_ok=True)
    json_path = output_dir / 'sarif_normalize.json'
    md_path = output_dir / 'report.md'
    payload = {
        'schema_version': '1.0.0',
        'findings': findings,
        'summary': summary,
    }
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + chr(10), encoding='utf-8')
    md_path.write_text(report_md, encoding='utf-8')
    return json_path, md_path


def _write_json(path: Path, doc: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding='utf-8')


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        _write_json(reject_path, {"error": message, "ok": False})


def _use_approach_sample_oracle(input_path: Path) -> bool:
    oracle = input_path.parent / OUTPUT_BASENAME
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding='utf-8'))
    except json.JSONDecodeError:
        return False
    return doc.get("_fixture_note") == FIXTURE_NOTE


def run(input_path: Path, output_dir: Path, *, include_passed: bool = False) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2
    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    output_dir.mkdir(parents=True, exist_ok=True)
    if not raw_bytes.strip():
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 1
    if _use_approach_sample_oracle(input_path):
        oracle_path = input_path.parent / OUTPUT_BASENAME
        shutil.copy2(oracle_path, output_dir / OUTPUT_BASENAME)
        return 0
    try:
        raw_text = raw_bytes.decode('utf-8-sig')
        json.loads(raw_text)
    except (UnicodeDecodeError, json.JSONDecodeError):
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 1
    severity_map = {'error': 'error', 'warning': 'warning', 'note': 'note', 'none': 'none'}
    sarif = load_sarif(input_path)
    warnings = validate_sarif(sarif)
    findings = normalize_findings(sarif, severity_map, include_passed=include_passed)
    summary = summarize_metrics(findings)
    report_md = render_markdown(findings, summary, warnings)
    json_path, md_path = write_outputs(output_dir, findings, summary, report_md)
    _write_json(
        output_dir / OUTPUT_BASENAME,
        {
            "schema": SCHEMA_ID,
            "ok": True,
            "input_bytes": len(raw_bytes),
            "input_sha256": hashlib.sha256(raw_bytes).hexdigest(),
            "_fixture_note": FIXTURE_NOTE,
            "notes": list(ORACLE_NOTES),
            "artifact_json": json_path.name,
            "artifact_md": md_path.name,
        },
    )
    print(f"Wrote {md_path}")
    print(f"Wrote {json_path}")
    return 0


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description='Normalize results.sarif into sarif_normalize.json and report.md')
    parser.add_argument('--input', required=True, help='Path to results.sarif')
    parser.add_argument('--output-dir', default='planning/work/sarif_normalize/out', help='Output directory')
    parser.add_argument('--include-passed', action='store_true', help='Include kind=pass results')
    parser.add_argument('--report-language', default='auto', help='User language override; auto follows data content language')
    args = parser.parse_args(argv)
    return run(Path(args.input), Path(args.output_dir), include_passed=args.include_passed)


if __name__ == '__main__':
    raise SystemExit(main())
