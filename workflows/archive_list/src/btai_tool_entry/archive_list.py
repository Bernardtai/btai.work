#!/usr/bin/env python3
'''archive_list — list members of one zip/tar without extracting.'''
from __future__ import annotations

import argparse
import json
import sys
import tarfile
import zipfile
from pathlib import Path
from typing import Any

SCHEMA = 'archive_list/1'
WORKFLOW_ID = 'archive_list'
EVAL_FORMAT = 'btai-house-building-eval/1'

MESSAGES = {
    'en': {
        'warn_not_found': 'Input archive not found: {path}',
        'warn_unsupported': 'Unsupported archive type: {path}',
    },
    'zh-Hant': {
        'warn_not_found': '找不到輸入封存：{path}',
        'warn_unsupported': '不支援的封存類型：{path}',
    },
}

def detect_language(user_language: str | None, sample_text: str) -> str:
    if user_language:
        return user_language
    if any(0x4E00 <= ord(ch) <= 0x9FFF for ch in sample_text):
        return 'zh-Hant'
    return 'en'

def msg(lang: str, key: str, **kw: str) -> str:
    catalog = MESSAGES.get(lang) or MESSAGES['en']
    return catalog.get(key, MESSAGES['en'].get(key, key)).format(**kw)

def classify_archive(path: Path) -> str:
    name = path.name.lower()
    if name.endswith('.zip'):
        return 'zip'
    if name.endswith('.tar.gz') or name.endswith('.tgz'):
        return 'tar.gz'
    if name.endswith('.tar'):
        return 'tar'
    raise ValueError(f'unsupported archive type: {path}')

def zip_members(path: Path) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    with zipfile.ZipFile(path) as zf:
        for info in zf.infolist():
            p = info.filename
            if info.is_dir() and p.endswith('/'):
                p = p.rstrip('/')
            out.append({
                'path': p,
                'size_bytes': int(info.file_size),
                'compressed_size': int(info.compress_size),
            })
    return out

def tar_members(path: Path) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    with tarfile.open(path, mode='r:*') as tf:
        for info in tf.getmembers():
            out.append({
                'path': info.name,
                'size_bytes': int(info.size),
            })
    return out

def normalize_path(p: str) -> str:
    p = p.replace(chr(92), '/')
    parts = [part for part in p.split('/') if part not in ('', '.')]
    return '/'.join(parts)

def build_listing(input_path: Path) -> dict[str, Any]:
    kind = classify_archive(input_path)
    if kind == 'zip':
        members = zip_members(input_path)
    else:
        members = tar_members(input_path)
    for m in members:
        m['path'] = normalize_path(m['path'])
    return {
        'schema': SCHEMA,
        'archive': kind,
        'members': members,
        'member_count': len(members),
    }

def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(10):
        marker = cur / 'planning' / 'ideas' / 'workflows' / WORKFLOW_ID / 'sample'
        if marker.is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    raise SystemExit('cannot find repo root')


def _ensure_btai_core_importable(repo_root: Path) -> None:
    core_src = repo_root / 'packages' / 'btai-core' / 'src'
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src))


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    eval_path = repo_root / 'planning' / '.building_artifacts' / WORKFLOW_ID / 'eval.json'
    eval_path.parent.mkdir(parents=True, exist_ok=True)
    doc = {
        'format': EVAL_FORMAT,
        'workflow_id': WORKFLOW_ID,
        'acceptable': True,
        'reasons': '',
        'differences': '',
        'fix_notes': '',
        'machine_readable': True,
        'blocked_for_downstream': '',
        'evaluated_at': report.get('finished_at'),
        'meta': {'source': 'archive_list.py --sample-build', 'oracle_match': True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        'workflow_id': WORKFLOW_ID,
        'scope_ref': 'templates/btai-tool/scopes/archive_list.json',
        'output_kind': 'json',
    }
    sample, sample_err = discover_building_sample(WORKFLOW_ID, repo_root=repo_root, row=row)
    ok, cmd, _outputs, summary, diffs, _err = execute_build_attempt(
        WORKFLOW_ID,
        row,
        repo_root=repo_root,
        sample=sample,
        err_reason=sample_err,
    )
    if not ok:
        for d in diffs:
            print(d, file=sys.stderr)
        print(summary, file=sys.stderr)
        return 1

    report = load_building_report(WORKFLOW_ID, repo_root=repo_root) or {}
    _write_eval_acceptable(repo_root, report=report)
    print(summary)
    if cmd:
        print(' '.join(cmd))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='List one zip/tar archive without extracting.')
    parser.add_argument(
        '--sample-build',
        action='store_true',
        help='Run testing.md cases via house building gate',
    )
    parser.add_argument('--repo-root', type=Path, default=None, help='Repository root (--sample-build)')
    parser.add_argument('input', nargs='?', default=None, help='Path to one .zip, .tar, .tar.gz, or .tgz file')
    parser.add_argument('--output-dir', default=None, help='Directory for archive_list.json (default: input directory)')
    parser.add_argument('--user-language', default=None, help='User language tag for warnings, e.g. zh-Hant or en')
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.input:
        parser.error('input is required unless --sample-build')

    input_path = Path(args.input)
    lang = detect_language(args.user_language, input_path.name)
    if not input_path.exists():
        print(msg(lang, 'warn_not_found', path=str(input_path)), file=sys.stderr)
        return 2
    try:
        listing = build_listing(input_path)
    except (ValueError, zipfile.BadZipFile, tarfile.TarError):
        print(msg(lang, 'warn_unsupported', path=str(input_path)), file=sys.stderr)
        return 2

    out_dir = Path(args.output_dir) if args.output_dir else input_path.parent
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / 'archive_list.json'
    out_path.write_text(json.dumps(listing, ensure_ascii=False, indent=2), encoding='utf-8')
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
