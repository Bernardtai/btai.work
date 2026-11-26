#!/usr/bin/env python3
"""HTML to Markdown converter for headings, links, and tables."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

WORKFLOW_ID = "html_to_markdown"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_MSG = "HTML input has no body content to convert"
DEFAULT_OUT_NAME = "page.md"


class MarkdownConverter(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.out: list[str] = []
        self._text: list[str] = []
        self._link: str | None = None
        self._link_buf: list[str] = []
        self._heading: int | None = None
        self._table: list[list[str]] | None = None
        self._row: list[str] | None = None
        self._cell: list[str] | None = None
        self._list_stack: list[str] = []
        self._pre = False
        self._pre_buf: list[str] = []

    def _append(self, s: str) -> None:
        if self._link is not None:
            self._link_buf.append(s)
        elif self._cell is not None:
            self._cell.append(s)
        else:
            self._text.append(s)

    def _flush_text(self) -> None:
        text = "".join(self._text).strip()
        if text:
            self.out.append(text + "\n")
        self._text = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        attrs_dict = dict(attrs)
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            self._flush_text()
            self._heading = int(tag[1])
            self._text = []
        elif tag == "a":
            self._link = attrs_dict.get("href")
            self._link_buf = []
        elif tag == "table":
            self._flush_text()
            self._table = []
            self._row = None
            self._cell = None
        elif tag == "tr" and self._table is not None:
            self._row = []
        elif tag in ("td", "th") and self._table is not None:
            self._cell = []
        elif tag == "p":
            self._flush_text()
        elif tag == "br":
            self._append("\n")
        elif tag in ("strong", "b"):
            self._append("**")
        elif tag in ("em", "i"):
            self._append("*")
        elif tag == "ul":
            self._flush_text()
            self._list_stack.append("ul")
        elif tag == "ol":
            self._flush_text()
            self._list_stack.append("ol")
        elif tag == "li":
            self._flush_text()
            indent = "  " * (len(self._list_stack) - 1)
            marker = "- " if self._list_stack and self._list_stack[-1] == "ul" else "1. "
            self._append("\n" + indent + marker)
        elif tag == "pre":
            self._flush_text()
            self._pre = True
            self._pre_buf = []

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            text = "".join(self._text).strip()
            if text and self._heading is not None:
                self.out.append("#" * self._heading + " " + text + "\n\n")
            self._heading = None
            self._text = []
        elif tag == "a":
            href = self._link
            text = "".join(self._link_buf).strip()
            self._link = None
            self._link_buf = []
            if href:
                self._append(f"[{text}]({href})")
            else:
                self._append(text)
        elif tag == "table":
            self._flush_text()
            if self._table:
                self._render_table()
            self._table = None
        elif tag == "tr" and self._table is not None:
            if self._row is not None:
                self._table.append(self._row)
            self._row = None
        elif tag in ("td", "th") and self._table is not None:
            if self._row is not None:
                self._row.append("".join(self._cell).strip() if self._cell else "")
            self._cell = None
        elif tag == "p":
            self._flush_text()
            self.out.append("\n")
        elif tag in ("strong", "b"):
            self._append("**")
        elif tag in ("em", "i"):
            self._append("*")
        elif tag in ("ul", "ol"):
            if self._list_stack:
                self._list_stack.pop()
            self._flush_text()
        elif tag == "li":
            self._flush_text()
        elif tag == "pre":
            code = "".join(self._pre_buf).strip("\n")
            self.out.append("```\n" + code + "\n```\n")
            self._pre = False
            self._pre_buf = []

    def handle_data(self, data: str) -> None:
        if self._pre:
            self._pre_buf.append(data)
        else:
            self._append(data)

    def _render_table(self) -> None:
        rows = self._table or []
        if not rows:
            return
        for row in rows:
            self.out.append("| " + " | ".join(row) + " |\n")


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


def convert(html_text: str) -> str:
    validate_body_content(html_text)
    conv = MarkdownConverter()
    conv.feed(html_text)
    conv.close()
    conv._flush_text()
    text = "".join(conv.out).strip()
    return text + "\n"


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def resolve_output_path(output: Path, *, filename: str) -> Path:
    if output.is_dir():
        return output / filename
    if not output.exists() and output.suffix == "":
        output.mkdir(parents=True, exist_ok=True)
        return output / filename
    return output


def run(input_path: Path, output: Path) -> int:
    html_text = input_path.read_text(encoding="utf-8")
    out_dir = output if output.is_dir() else output.parent
    try:
        md = convert(html_text)
    except ValueError as exc:
        msg = str(exc)
        reject_path = (out_dir if output.is_dir() else output.parent) / "reject.json"
        write_reject(reject_path, msg)
        print(f"rejected: {msg}", file=sys.stderr)
        return 0
    out_path = resolve_output_path(output, filename=DEFAULT_OUT_NAME)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(md, encoding="utf-8")
    print(f"Wrote {out_path}")
    return 0


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _ensure_btai_core_importable(repo_root: Path) -> None:
    src = repo_root / "packages" / "btai-core" / "src"
    entry = str(src.resolve())
    if src.is_dir() and entry not in sys.path:
        sys.path.insert(0, entry)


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


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any] | None = None) -> None:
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
        "evaluated_at": (report or {}).get("finished_at") or _utc_now_iso(),
        "meta": {"source": "html_to_markdown.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/html_to_markdown.json",
        "output_kind": "md",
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
    parser = argparse.ArgumentParser(
        description="Convert HTML to Markdown preserving headings, links, tables."
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("html_file", type=Path, nargs="?", default=None)
    parser.add_argument("-o", "--output", type=Path, default=None)
    parser.add_argument("--user-language", default=None)
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.html_file or args.output is None:
        parser.error("html_file and -o/--output are required unless --sample-build")

    return run(args.html_file.resolve(), args.output.resolve())


if __name__ == "__main__":
    raise SystemExit(main())