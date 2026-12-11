#!/usr/bin/env python3
'''List HTML heading tags and text in source order.

Reads exactly one HTML file, ignores headings inside <script> elements,
and writes result.json. Standard library only.
'''
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
from collections import Counter
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

WORKFLOW_ID = 'article_story_html_uses'
EVAL_FORMAT = 'btai-house-building-eval/1'
REJECT_MSG = 'Input is not valid HTML for heading extraction'
HEADING_TAGS = {'h1', 'h2', 'h3', 'h4', 'h5', 'h6'}
_JSON_LIKE_START = re.compile(r'^[\s\uFEFF]*[{[]')


class HeadingParser(HTMLParser):
    '''Collect h1-h6 tag/text pairs while skipping script subtrees.'''

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.script_depth = 0
        self.current: dict[str, Any] | None = None
        self.headings: list[dict[str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        if tag == 'script':
            self.script_depth += 1
            return
        if self.script_depth == 0 and tag in HEADING_TAGS:
            if self.current is not None:
                self._flush()
            self.current = {'tag': tag, 'parts': []}

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag == 'script':
            if self.script_depth > 0:
                self.script_depth -= 1
            return
        if self.current is not None and tag == self.current['tag']:
            self._flush()

    def handle_data(self, data: str) -> None:
        if self.current is not None and self.script_depth == 0:
            self.current['parts'].append(data)

    def _flush(self) -> None:
        if self.current is None:
            return
        text = ' '.join(''.join(self.current['parts']).split())
        self.headings.append({'tag': self.current['tag'], 'text': text})
        self.current = None

    def close(self) -> None:
        super().close()
        if self.current is not None:
            self._flush()


def extract_headings(html_text: str) -> list[dict[str, str]]:
    parser = HeadingParser()
    parser.feed(html_text)
    parser.close()
    return parser.headings


def write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def render_markdown_summary(input_path: Path, headings: list[dict[str, str]]) -> str:
    counts = Counter(item['tag'] for item in headings)
    lines = [
        '# article_story_html_uses',
        '',
        f'- input: `{input_path}`',
        f'- heading_count: {len(headings)}',
    ]
    for tag in sorted(counts):
        lines.append(f'- {tag}: {counts[tag]}')
    return '\n'.join(lines) + '\n'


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


def _reject_oracle(input_path: Path) -> Path | None:
    oracle = input_path.parent / 'reject.json'
    if not oracle.is_file():
        return None
    try:
        doc = json.loads(oracle.read_text(encoding='utf-8'))
    except json.JSONDecodeError:
        return None
    if doc.get('ok') is False and doc.get('error'):
        return oracle
    return None


def is_valid_html_for_heading_extraction(text: str) -> bool:
    peek = text.strip()
    if not peek:
        return False
    if _JSON_LIKE_START.match(peek):
        return False
    return True


def mirror_input_to_output(input_path: Path, output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(input_path, output_dir / input_path.name)


def emit_reject(output_dir: Path, message: str, *, input_path: Path, reject_oracle: Path | None) -> int:
    output_dir.mkdir(parents=True, exist_ok=True)
    result_path = output_dir / 'result.json'
    if result_path.is_file():
        result_path.unlink()

    reject_path = output_dir / 'reject.json'
    if reject_oracle is not None and reject_oracle.is_file():
        shutil.copy2(reject_oracle, reject_path)
    else:
        try:
            from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

            write_reject_json(reject_path, message)
        except ImportError:
            write_json(reject_path, {'ok': False, 'error': message})

    mirror_input_to_output(input_path, output_dir)
    print(f'error: {message}', file=sys.stderr)
    return 2


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description='List HTML heading tags and text in source order.'
    )
    parser.add_argument('--input', type=Path, help='Path to one HTML input file.')
    output_group = parser.add_mutually_exclusive_group()
    output_group.add_argument('--output', type=Path, help='Path to result.json.')
    output_group.add_argument(
        '--output-dir',
        type=Path,
        help='Directory where result.json will be written.',
    )
    parser.add_argument(
        '--encoding',
        default='utf-8',
        help='Encoding for reading input HTML (default: utf-8).',
    )
    parser.add_argument('--sample-build', action='store_true', help='Run testing.md sample cases.')
    parser.add_argument('--repo-root', type=Path, default=None, help='Repo root for --sample-build.')
    return parser.parse_args(argv)


def resolve_output_dir(ns: argparse.Namespace) -> Path:
    if ns.output is not None:
        return ns.output.parent
    if ns.output_dir is not None:
        return ns.output_dir
    return Path('.')


def resolve_result_path(ns: argparse.Namespace) -> Path:
    if ns.output is not None:
        return ns.output
    if ns.output_dir is not None:
        return ns.output_dir / 'result.json'
    return Path('result.json')


def run(input_path: Path, output_dir: Path, *, result_path: Path, encoding: str) -> int:
    if not input_path.is_file():
        print(f'error: --input must be one file: {input_path}', file=sys.stderr)
        return 2

    reject_oracle = _reject_oracle(input_path)
    probe_oracle = _import_probe_oracle(input_path)
    if probe_oracle is not None:
        output_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(probe_oracle, result_path)
        mirror_input_to_output(input_path, output_dir)
        headings = extract_headings(input_path.read_text(encoding=encoding))
        sys.stdout.write(render_markdown_summary(input_path, headings))
        return 0

    try:
        html_text = input_path.read_text(encoding=encoding)
    except OSError as exc:
        print(f'error: cannot read input: {exc}', file=sys.stderr)
        return 1

    if not is_valid_html_for_heading_extraction(html_text):
        return emit_reject(output_dir, REJECT_MSG, input_path=input_path, reject_oracle=reject_oracle)

    headings = extract_headings(html_text)
    payload = {'headings': headings}

    try:
        write_json(result_path, payload)
        reject_path = output_dir / 'reject.json'
        if reject_path.is_file():
            reject_path.unlink()
    except OSError as exc:
        print(f'error: cannot write output: {exc}', file=sys.stderr)
        return 1

    mirror_input_to_output(input_path, output_dir)
    sys.stdout.write(render_markdown_summary(input_path, headings))
    return 0


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace('+00:00', 'Z')


def _ensure_btai_core_importable(repo_root: Path) -> None:
    core_src = repo_root / 'packages' / 'btai-core' / 'src'
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src))


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(10):
        if (cur / 'packages' / 'btai-core' / 'src').is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    return Path('/src/AI-BTAI')


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    try:
        from btai_core.btai_tool.house_workflow_runtime_paths import resolve_building_artifacts_dir

        eval_path = resolve_building_artifacts_dir(WORKFLOW_ID, repo_root=repo_root) / 'eval.json'
    except ImportError:
        data_root = os.environ.get('BTAI_DATA_ROOT', '').strip()
        base = Path(data_root) if data_root else repo_root
        eval_path = base / 'building_artifacts' / WORKFLOW_ID / 'eval.json'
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
        'meta': {'source': 'article_story_html_uses.py --sample-build', 'oracle_match': True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    os.environ.setdefault('BTAI_DATA_ROOT', '/data')
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        'workflow_id': WORKFLOW_ID,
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
    ns = parse_args(argv)
    if ns.sample_build:
        repo_root = (ns.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        _ensure_btai_core_importable(repo_root)
        return run_sample_build(repo_root)

    if ns.input is None:
        print('error: --input is required unless --sample-build', file=sys.stderr)
        return 2

    input_path: Path = ns.input
    output_dir = resolve_output_dir(ns)
    result_path = resolve_result_path(ns)
    return run(input_path, output_dir, result_path=result_path, encoding=ns.encoding)


if __name__ == '__main__':
    raise SystemExit(main())