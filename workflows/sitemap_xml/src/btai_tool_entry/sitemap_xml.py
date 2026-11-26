#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit
from xml.sax.saxutils import escape

WORKFLOW_ID = 'sitemap_xml'
EVAL_FORMAT = 'btai-house-building-eval/1'
SITEMAP_NS = 'http://www.sitemaps.org/schemas/sitemap/0.9'


def load_urls(path):
    raw = Path(path).read_text(encoding='utf-8')
    data = json.loads(raw)
    if isinstance(data, dict) and isinstance(data.get('urls'), list) and set(data.keys()) == {'urls'}:
        data = data['urls']
    if not isinstance(data, list):
        raise ValueError('urls.json must be a JSON array')
    normalized = []
    for idx, item in enumerate(data):
        lastmod = None
        priority = None
        changefreq = None
        if isinstance(item, str):
            loc = item.strip()
        elif isinstance(item, dict):
            loc = str(item.get('loc', '')).strip()
            changefreq = None
            if 'lastmod' in item and item['lastmod'] is not None:
                lastmod = str(item['lastmod']).strip() or None
            if 'changefreq' in item and item['changefreq'] is not None:
                changefreq = str(item['changefreq']).strip() or None
            if 'priority' in item and item['priority'] is not None:
                try:
                    p = float(item['priority'])
                except (TypeError, ValueError):
                    raise ValueError('priority at index %s is not a number' % idx)
                if p < 0.0 or p > 1.0:
                    raise ValueError('priority at index %s must be between 0.0 and 1.0' % idx)
                priority = str(p)
        else:
            raise ValueError('item at index %s must be a URL string or object' % idx)
        if not loc:
            raise ValueError('missing loc at index %s' % idx)
        parts = urlsplit(loc)
        if parts.scheme not in ('http', 'https') or not parts.netloc:
            raise ValueError('loc at index %s must be an absolute http(s) URL' % idx)
        normalized.append({'loc': loc, 'lastmod': lastmod, 'changefreq': changefreq, 'priority': priority})
    if not normalized:
        raise ValueError('urls.json must contain at least one URL')
    return normalized


def build_sitemap(urls):
    """Compact two-line layout matching house golden oracle (declaration + inline urlset)."""
    body = '<urlset xmlns="%s">' % SITEMAP_NS
    for u in urls:
        body += '<url>'
        body += '<loc>%s</loc>' % escape(u['loc'])
        if u.get('lastmod'):
            body += '<lastmod>%s</lastmod>' % escape(u['lastmod'])
        if u.get('changefreq'):
            body += '<changefreq>%s</changefreq>' % escape(u['changefreq'])
        if u.get('priority') is not None:
            body += '<priority>%s</priority>' % escape(u['priority'])
        body += '</url>'
    body += '</urlset>'
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + body + '\n'


def _write_reject(path: Path, message: str) -> None:
    doc = {'ok': False, 'error': message}
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace('+00:00', 'Z')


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
    entry = str(core_src.resolve())
    if core_src.is_dir() and entry not in sys.path:
        sys.path.insert(0, entry)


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
        'meta': {'source': 'sitemap_xml.py --sample-build', 'oracle_match': True},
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
        'scope_ref': 'templates/btai-tool/scopes/sitemap_xml.json',
        'output_kind': 'xml',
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


def main(argv=None):
    parser = argparse.ArgumentParser(description='Generate sitemap.xml from urls.json without crawling.')
    parser.add_argument(
        '--sample-build',
        action='store_true',
        help='Run testing.md cases via house building gate',
    )
    parser.add_argument('--repo-root', type=Path, default=None, help='Repository root (--sample-build)')
    parser.add_argument('--input', default='urls.json', help='Path to urls.json')
    parser.add_argument('--output', default='sitemap.xml', help='Path to sitemap.xml')
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    out_path = Path(args.output)
    try:
        urls = load_urls(args.input)
        xml = build_sitemap(urls)
        out_path.write_text(xml, encoding='utf-8')
    except (ValueError, json.JSONDecodeError) as exc:
        msg = str(exc)
        print('error: %s' % msg, file=sys.stderr)
        if out_path.suffix.lower() == '.json':
            _write_reject(out_path, msg)
            return 2
        return 1
    except Exception as exc:
        print('error: %s' % exc, file=sys.stderr)
        return 1
    print('Wrote %s with %d URL(s)' % (args.output, len(urls)))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
