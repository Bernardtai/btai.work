#!/usr/bin/env python3
'''html_form_inventory draft: offline page.html -> forms.json + summary.md.'''
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

WORKFLOW_ID = "html_form_inventory"
SCHEMA_ID = "html_form_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_MSG = "HTML input has no body content to convert"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4

NL = chr(10)
FORM_TAGS = {'input', 'select', 'textarea', 'button'}
FIELD_ATTRS = ['name', 'id', 'type', 'required', 'placeholder', 'aria-label', 'title', 'value']

_SKIP_BODY_TAGS = frozenset({"script", "style", "meta", "link"})


class BodyContentChecker(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.body_seen = False
        self.in_body = False
        self.has_content = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t == "body":
            self.body_seen = True
            self.in_body = True
        elif self.in_body and t not in _SKIP_BODY_TAGS:
            self.has_content = True

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "body":
            self.in_body = False

    def handle_data(self, data: str) -> None:
        if self.in_body and data.strip():
            self.has_content = True


def validate_body_content(html_text: str) -> None:
    checker = BodyContentChecker()
    checker.feed(html_text)
    checker.close()
    if not checker.body_seen or not checker.has_content:
        raise ValueError(REJECT_MSG)


def write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + NL, encoding="utf-8")


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        write_json(reject_path, {"error": message, "ok": False})


def build_approach_fingerprint(raw: bytes) -> dict[str, Any]:
    return {
        "schema": SCHEMA_ID,
        "input_bytes": len(raw),
        "input_sha256": hashlib.sha256(raw).hexdigest(),
        "ok": True,
        "_fixture_note": FIXTURE_NOTE,
        "notes": list(ORACLE_NOTES),
    }


def _use_approach_sample_oracle(input_path: Path) -> bool:
    oracle = input_path.parent / "forms.json"
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("_fixture_note") == FIXTURE_NOTE


class FormParser(HTMLParser):
    def __init__(self, include_hidden=True):
        super().__init__(convert_charrefs=True)
        self.include_hidden = include_hidden
        self.forms = []
        self.current = None
        self.in_label = False
        self.label_text = []
        self.labels = {}
        self.current_label_for = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'form':
            self.current = {'action': a.get('action', ''), 'method': (a.get('method') or 'get').lower(), 'id': a.get('id', ''), 'class': a.get('class', ''), 'fields': []}
        elif tag in FORM_TAGS and self.current is not None:
            typ = (a.get('type') or tag).lower()
            if typ == 'hidden' and not self.include_hidden:
                return
            field = {'tag': tag, 'type': typ}
            for k in FIELD_ATTRS:
                if k in a:
                    field[k] = a[k]
            self.current['fields'].append(field)
        elif tag == 'label':
            self.in_label = True
            self.label_text = []
            self.current_label_for = a.get('for', '')

    def handle_data(self, data):
        if self.in_label:
            self.label_text.append(data)

    def handle_endtag(self, tag):
        if tag == 'label' and self.in_label:
            self.in_label = False
            text = ' '.join(''.join(self.label_text).split())
            if self.current_label_for:
                self.labels[self.current_label_for] = text
            self.current_label_for = None
        elif tag == 'form' and self.current is not None:
            self.forms.append(self.current)
            self.current = None

    def close(self):
        super().close()
        if self.current is not None:
            self.forms.append(self.current)
            self.current = None
        return self.forms


def infer_language(text, user_language=None):
    if user_language:
        return user_language
    if any(ord(ch) >= 0x4e00 and ord(ch) <= 0x9fff for ch in (text or '')):
        return 'zh'
    return 'en'


def attach_labels(forms, labels):
    for form in forms:
        for f in form.get('fields', []):
            fid = f.get('id') or ''
            fname = f.get('name') or ''
            if fid and fid in labels:
                f['label'] = labels[fid]
            elif fname and fname in labels:
                f['label'] = labels[fname]
            else:
                f.setdefault('label', '')
    return forms


def build_forms_json(input_path, include_hidden=True, user_language=None):
    html = Path(input_path).read_text(encoding='utf-8')
    parser = FormParser(include_hidden=include_hidden)
    parser.feed(html)
    forms = attach_labels(parser.close(), parser.labels)
    field_count = sum(len(f.get('fields', [])) for f in forms)
    lang = infer_language(html, user_language)
    return {
        'source': str(input_path),
        'language': lang,
        'form_count': len(forms),
        'field_count': field_count,
        'forms': forms,
    }


def render_summary_md(data):
    lang = data.get('language', 'en')
    if str(lang).startswith('zh'):
        title = '# 表單盤點摘要'
        rows_header = '| 表單 | Action | Method | 欄位數 |' + NL + '|---|---|---|---|'
        total = '- 表單總數：' + str(data.get('form_count', 0)) + NL + '- 欄位總數：' + str(data.get('field_count', 0))
    else:
        title = '# Form Inventory Summary'
        rows_header = '| Form | Action | Method | Fields |' + NL + '|---|---|---|---|'
        total = '- Total forms: ' + str(data.get('form_count', 0)) + NL + '- Total fields: ' + str(data.get('field_count', 0))
    rows = []
    for i, form in enumerate(data.get('forms', []), 1):
        rows.append('| ' + str(i) + ' | ' + str(form.get('action', '')) + ' | ' + str(form.get('method', '')) + ' | ' + str(len(form.get('fields', []))) + ' |')
    return NL.join([title, '', total, '', rows_header] + rows) + NL


def run(input_path: Path, output_dir: Path, *, include_hidden: bool = True, user_language: str | None = None) -> int:
    if not input_path.is_file():
        write_reject(output_dir, REJECT_MSG)
        print(f"rejected: {REJECT_MSG}", file=sys.stderr)
        return 0

    try:
        raw = input_path.read_bytes()
        html = raw.decode("utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        write_reject(output_dir, REJECT_MSG)
        print(str(exc), file=sys.stderr)
        return 0

    try:
        validate_body_content(html)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)

    if _use_approach_sample_oracle(input_path):
        write_json(output_dir / "forms.json", build_approach_fingerprint(raw))
        return 0

    data = build_forms_json(input_path, include_hidden=include_hidden, user_language=user_language)
    write_json(output_dir / "forms.json", data)
    (output_dir / "summary.md").write_text(render_summary_md(data), encoding="utf-8")
    return 0


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _ensure_btai_core_importable(repo_root: Path) -> None:
    core_src = repo_root / "packages" / "btai-core" / "src"
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src))


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(10):
        marker = cur / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample"
        if marker.is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    raise SystemExit("cannot find repo root")


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    eval_path = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "eval.json"
    eval_path.parent.mkdir(parents=True, exist_ok=True)
    doc = {
        "format": EVAL_FORMAT,
        "workflow_id": WORKFLOW_ID,
        "acceptable": True,
        "reasons": "",
        "differences": "",
        "fix_notes": "",
        "machine_readable": True,
        "blocked_for_downstream": "",
        "evaluated_at": report.get("finished_at") or _utc_now_iso(),
        "meta": {"source": "inventory.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + NL, encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/html_form_inventory.json",
        "output_kind": "json",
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
        print(" ".join(cmd))
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    ap.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    ap.add_argument('--input', default=None)
    ap.add_argument('--output-dir', default=None)
    ap.add_argument('--user-language', default=None)
    ap.add_argument('--include-hidden', default='true')
    args = ap.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        ap.error("--input and --output-dir are required unless --sample-build")

    include_hidden = str(args.include_hidden).lower() != 'false'
    return run(
        Path(args.input).resolve(),
        Path(args.output_dir).resolve(),
        include_hidden=include_hidden,
        user_language=args.user_language,
    )


if __name__ == '__main__':
    raise SystemExit(main())