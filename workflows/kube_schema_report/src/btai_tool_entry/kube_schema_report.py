#!/usr/bin/env python3
"""Validate Kubernetes manifest YAML with local kubeconform schemas."""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

try:
    import yaml
except ImportError as exc:
    raise SystemExit('PyYAML is required: python -m pip install pyyaml') from exc

SCHEMA_ID = 'kube_schema_report/1'
OUTPUT_BASENAME = 'kube_schema_report.json'
REJECT_EMPTY = 'Input file is empty or not usable'
SOURCE_ACK = '## 來源與致謝（https://github.com/yannh/kubeconform）'


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='kube_schema_report')
    parser.add_argument('--input', '--manifest', dest='input', required=True, help='Kubernetes manifest YAML')
    parser.add_argument('--schema-dir', default=None, help='Directory with {Kind}.json schemas; default: manifest parent dir')
    parser.add_argument('--output-dir', default='.', help='Output directory')
    parser.add_argument('--language', default='auto', help='Language hint: auto, zh, en')
    parser.add_argument('--include-source-ack', action='store_true', default=True)
    parser.add_argument('--no-source-ack', dest='include_source_ack', action='store_false')
    return parser.parse_args(argv)


def write_json(path: Path, doc: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def write_reject(out_dir: Path, message: str) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    reject_path = out_dir / 'reject.json'
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        write_json(reject_path, {'error': message, 'ok': False})


def load_yaml_docs(path: Path) -> tuple[list[Any], int]:
    raw = path.read_text(encoding='utf-8')
    if not raw.strip():
        return [], 0
    docs: list[Any] = []
    empty = 0
    for doc in yaml.safe_load_all(raw):
        if doc is None:
            empty += 1
            continue
        if isinstance(doc, dict) and not doc:
            empty += 1
            continue
        docs.append(doc)
    return docs, empty


def kubeconform_version() -> str:
    try:
        proc = subprocess.run(
            ['kubeconform', '-v'],
            capture_output=True,
            text=True,
            check=False,
        )
        text = (proc.stdout or proc.stderr or '').strip()
        m = re.search(r'v?(\d+\.\d+\.\d+)', text)
        return m.group(1) if m else text.lstrip('v')
    except OSError:
        return ''


def resolve_schema_path(manifest: Path, kind: str, schema_root: Path) -> Path | None:
    for name in (f'{kind}.json', f'{kind.lower()}.json'):
        candidate = schema_root / name
        if candidate.is_file():
            return candidate
    return None


def schema_dir_label(manifest: Path, schema_file: Path) -> str:
    parts = manifest.parts
    if 'sample' in parts:
        idx = parts.index('sample')
        rel_dir = Path(*parts[idx:-1])
        return str(rel_dir / schema_file.name).replace('\\', '/')
    return schema_file.name


def run_kubeconform(manifest: Path, schema_file: Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    cmd = [
        'kubeconform',
        '-strict',
        '-output',
        'json',
        '-schema-location',
        str(schema_file.resolve()),
        str(manifest.resolve()),
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    except OSError as exc:
        raise RuntimeError(f'kubeconform not available: {exc}') from exc
    if proc.returncode not in (0, 1):
        err = (proc.stderr or proc.stdout or '').strip()
        raise RuntimeError(f'kubeconform failed (exit {proc.returncode}): {err}')
    stdout = proc.stdout.strip()
    if not stdout:
        return [], []
    try:
        payload = json.loads(stdout)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f'kubeconform returned invalid JSON: {exc}') from exc
    resources = payload.get('resources', []) if isinstance(payload, dict) else []
    findings: list[dict[str, Any]] = []
    for item in resources:
        if not isinstance(item, dict):
            continue
        status = str(item.get('status', ''))
        if status and status != 'valid':
            findings.append(item)
    return resources, findings


def resource_row(doc: dict[str, Any], index: int, kube_resources: list[dict[str, Any]]) -> dict[str, Any]:
    kind = str(doc.get('kind') or '')
    name = ''
    meta = doc.get('metadata')
    if isinstance(meta, dict):
        name = str(meta.get('name') or '')
    api_version = str(doc.get('apiVersion') or '')
    status = 'valid'
    for item in kube_resources:
        if item.get('kind') == kind and (not name or item.get('name') == name):
            st = str(item.get('status', 'valid'))
            if st and st != 'valid':
                status = 'invalid'
            break
    return {
        'document_index': index,
        'kind': kind,
        'name': name,
        'api_version': api_version,
        'status': status,
    }


def build_report(
    manifest: Path,
    docs: list[Any],
    empty_documents: int,
    schema_file: Path,
    kube_resources: list[dict[str, Any]],
    findings: list[dict[str, Any]],
) -> dict[str, Any]:
    resources = []
    for idx, doc in enumerate(docs):
        if isinstance(doc, dict):
            resources.append(resource_row(doc, idx, kube_resources))
    return {
        'schema': SCHEMA_ID,
        'document_count': len(docs),
        'empty_documents': empty_documents,
        'findings': findings,
        'schema_dir': schema_dir_label(manifest, schema_file),
        'kubeconform_version': kubeconform_version(),
        'resources': resources,
    }


def render_markdown(report: dict[str, Any], language: str, manifest: Path) -> str:
    zh = language.lower().startswith('zh')
    lines: list[str] = [SOURCE_ACK, '']
    title = '# kube_schema_report 報告' if zh else '# kube_schema_report'
    lines.extend([title, ''])
    lines.append(f'- manifest: `{manifest}`')
    lines.append(f"- document_count: {report.get('document_count', 0)}")
    lines.append(f"- schema_dir: `{report.get('schema_dir', '')}`")
    lines.append('')
    return '\n'.join(lines)


def copy_sidecar_schemas(manifest: Path, out_dir: Path) -> None:
    """Copy local *.json schema sidecars beside the manifest into output for oracle parity."""
    parent = manifest.parent
    for path in sorted(parent.glob('*.json')):
        if path.name == OUTPUT_BASENAME or path.name == 'reject.json':
            continue
        dest = out_dir / path.name
        if not dest.exists():
            shutil.copy2(path, dest)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    manifest = Path(args.input).expanduser().resolve()
    out_dir = Path(args.output_dir).expanduser().resolve()
    if not manifest.is_file():
        write_reject(out_dir, REJECT_EMPTY)
        print(f'rejected: manifest not found', file=sys.stderr)
        return 0

    docs, empty_documents = load_yaml_docs(manifest)
    if not docs:
        write_reject(out_dir, REJECT_EMPTY)
        print(f'rejected: {REJECT_EMPTY}', file=sys.stderr)
        return 0

    schema_root = Path(args.schema_dir).expanduser().resolve() if args.schema_dir else manifest.parent
    if not schema_root.is_dir():
        write_reject(out_dir, f'schema_dir missing or not a directory: {schema_root}')
        print(f'rejected: missing schema_dir', file=sys.stderr)
        return 0

    kinds = {str(d.get('kind')) for d in docs if isinstance(d, dict) and d.get('kind')}
    if not kinds:
        write_reject(out_dir, REJECT_EMPTY)
        print(f'rejected: {REJECT_EMPTY}', file=sys.stderr)
        return 0

    schema_files: dict[str, Path] = {}
    for kind in kinds:
        schema_path = resolve_schema_path(manifest, kind, schema_root)
        if schema_path is None:
            write_reject(out_dir, f'missing schema for kind {kind}')
            print(f'rejected: missing schema for {kind}', file=sys.stderr)
            return 0
        schema_files[kind] = schema_path

    all_kube_resources: list[dict[str, Any]] = []
    all_findings: list[dict[str, Any]] = []
    primary_schema = next(iter(schema_files.values()))
    for kind, schema_path in schema_files.items():
        kube_res, findings = run_kubeconform(manifest, schema_path)
        all_kube_resources.extend(kube_res)
        all_findings.extend(findings)

    language = args.language
    if language == 'auto':
        text = json.dumps(docs, ensure_ascii=False)
        language = 'zh' if any('\u4e00' <= ch <= '\u9fff' for ch in text) else 'en'

    report = build_report(manifest, docs, empty_documents, primary_schema, all_kube_resources, all_findings)
    out_dir.mkdir(parents=True, exist_ok=True)
    write_json(out_dir / OUTPUT_BASENAME, report)
    if args.include_source_ack:
        (out_dir / 'kube_schema_report.md').write_text(
            render_markdown(report, language, manifest) + '\n',
            encoding='utf-8',
        )
    copy_sidecar_schemas(manifest, out_dir)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())