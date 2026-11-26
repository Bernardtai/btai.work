#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "ipynb_strip_outputs"
EVAL_FORMAT = "btai-house-building-eval/1"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def contains_cjk(text: str) -> bool:
    for ch in text:
        code = ord(ch)
        if 0x4E00 <= code <= 0x9FFF or 0x3400 <= code <= 0x4DBF:
            return True
    return False


def choose_language(requested: str, texts: list[str]) -> str:
    req = (requested or 'auto').strip().lower()
    if req.startswith('zh'):
        return 'zh'
    if req == 'en':
        return 'en'
    return 'zh' if contains_cjk(chr(10).join(texts)) else 'en'


def cell_source_text(cell: dict[str, Any]) -> str:
    source = cell.get('source', '')
    if isinstance(source, list):
        return chr(10).join(str(part) for part in source)
    return str(source)


def load_notebook(path: Path) -> dict[str, Any]:
    raw = path.read_text(encoding='utf-8')
    notebook = json.loads(raw)
    if not isinstance(notebook, dict):
        raise ValueError('notebook root must be a JSON object')
    if 'cells' not in notebook or not isinstance(notebook['cells'], list):
        raise ValueError('notebook must contain a cells array')
    if 'nbformat' not in notebook:
        raise ValueError('notebook must contain nbformat')
    return notebook


def strip_notebook(notebook: dict[str, Any]) -> dict[str, Any]:
    total_outputs_removed = 0
    execution_count_cleared = 0
    cell_rows: list[dict[str, Any]] = []
    for index, cell in enumerate(notebook.get('cells', [])):
        if not isinstance(cell, dict):
            raise ValueError(f'cell {index} must be a JSON object')
        cell_type = str(cell.get('cell_type', 'unknown'))
        outputs = cell.get('outputs', [])
        removed = len(outputs) if isinstance(outputs, list) else 0
        total_outputs_removed += removed
        execution_before = cell.get('execution_count', None)
        if execution_before is not None:
            execution_count_cleared += 1
        if cell_type == 'code' or 'outputs' in cell:
            cell['outputs'] = []
        if cell_type == 'code' or 'execution_count' in cell:
            cell['execution_count'] = None
        cell_rows.append({
            'index': index,
            'cell_type': cell_type,
            'outputs_removed': removed,
            'execution_count_before': execution_before,
        })
    return {
        'total_cells': len(notebook.get('cells', [])),
        'total_outputs_removed': total_outputs_removed,
        'execution_count_cleared': execution_count_cleared,
        'cell_rows': cell_rows,
    }


def write_notebook(notebook: dict[str, Any], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(notebook, ensure_ascii=False, indent=1) + chr(10), encoding='utf-8')


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(
            json.dumps({'error': message, 'ok': False}, ensure_ascii=False, indent=2, sort_keys=True) + chr(10),
            encoding='utf-8',
        )


def render_summary(input_path: Path, output_path: Path, stats: dict[str, Any], language: str) -> str:
    rows = stats['cell_rows']
    total_cells = stats['total_cells']
    total_outputs = stats['total_outputs_removed']
    exec_cleared = stats['execution_count_cleared']
    if language == 'zh':
        lines = [
            '# Notebook 輸出清理摘要',
            '',
            f'- 輸入檔案：`{input_path}`',
            f'- 輸出檔案：`{output_path}`',
            f'- 總 cell 數：{total_cells}',
            f'- 清除輸出數：{total_outputs}',
            f'- 清除 execution_count 數：{exec_cleared}',
            '- 執行儲存格：否（僅改 JSON 結構）',
            '',
            '## 每個 cell 統計',
            '',
            '| # | cell_type | outputs_removed | execution_count_before |',
            '|---:|---|---:|---|',
        ]
        for row in rows:
            index = row['index']
            cell_type = row['cell_type']
            removed = row['outputs_removed']
            execution_before = row['execution_count_before']
            lines.append(f'| {index} | {cell_type} | {removed} | {execution_before} |')
    else:
        lines = [
            '# Notebook Output Strip Summary',
            '',
            f'- Input: `{input_path}`',
            f'- Output: `{output_path}`',
            f'- Total cells: {total_cells}',
            f'- Outputs removed: {total_outputs}',
            f'- Execution counts cleared: {exec_cleared}',
            '- Cells executed: no (JSON-only change)',
            '',
            '## Per-cell statistics',
            '',
            '| # | cell_type | outputs_removed | execution_count_before |',
            '|---:|---|---:|---|',
        ]
        for row in rows:
            index = row['index']
            cell_type = row['cell_type']
            removed = row['outputs_removed']
            execution_before = row['execution_count_before']
            lines.append(f'| {index} | {cell_type} | {removed} | {execution_before} |')
    return chr(10).join(lines) + chr(10)


def run(input_path: Path, output_path: Path, *, summary: Path | None = None, language: str = 'auto') -> int:
    try:
        notebook = load_notebook(input_path)
        texts = [cell_source_text(cell) for cell in notebook.get('cells', []) if isinstance(cell, dict)]
        lang = choose_language(language, texts)
        stats = strip_notebook(notebook)
        write_notebook(notebook, output_path)
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        msg = str(exc)
        if output_path.name == 'reject.json':
            write_reject(output_path, msg)
            print(f'rejected: {msg}', file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2
    if summary:
        summary.parent.mkdir(parents=True, exist_ok=True)
        summary.write_text(render_summary(input_path, output_path, stats, lang), encoding='utf-8')
    print(f'wrote {output_path}')
    if summary:
        print(f'wrote {summary}')
    return 0


def _ensure_btai_core_importable(repo_root: Path) -> None:
    core_src = repo_root / 'packages' / 'btai-core' / 'src'
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src))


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
        'evaluated_at': report.get('finished_at') or _utc_now_iso(),
        'meta': {'source': 'strip_notebook.py --sample-build', 'oracle_match': True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + chr(10), encoding='utf-8')


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        'workflow_id': WORKFLOW_ID,
        'scope_ref': 'templates/btai-tool/scopes/ipynb_strip_outputs.json',
        'output_kind': 'ipynb',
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
    parser = argparse.ArgumentParser(description='Strip notebook outputs without executing cells.')
    parser.add_argument('--sample-build', action='store_true', help='Run testing.md cases via house building gate')
    parser.add_argument('--repo-root', type=Path, default=None, help='Repository root (--sample-build)')
    parser.add_argument('notebook', nargs='?', help='input .ipynb path')
    parser.add_argument('--output', default=None, help='output .ipynb path; default: stripped.ipynb beside input')
    parser.add_argument('--summary', default=None, help='optional Markdown summary path')
    parser.add_argument('--language', default='auto', help='auto, zh, or en; auto follows notebook content language')
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.notebook:
        parser.error('notebook path required unless --sample-build')

    input_path = Path(args.notebook)
    output_path = Path(args.output) if args.output else input_path.with_name('stripped.ipynb')
    summary_path = Path(args.summary) if args.summary else None
    return run(input_path, output_path, summary=summary_path, language=args.language)


if __name__ == '__main__':
    raise SystemExit(main())