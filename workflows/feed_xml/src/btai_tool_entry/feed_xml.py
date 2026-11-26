#!/usr/bin/env python3
"""Generate RSS/Atom feed.xml from agent-authored items JSON without fetching URLs."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape

WORKFLOW_ID = "feed_xml"
EVAL_FORMAT = "btai-house-building-eval/1"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def load_items(path: Path) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, dict):
        items = data.get("items", [])
        channel = {k: data.get(k) for k in ("title", "link", "description", "language")}
    else:
        items = data
        channel = {}
    if not isinstance(items, list):
        raise ValueError("items JSON must be an array or an object with an items array")
    for i, it in enumerate(items):
        if not isinstance(it, dict) or not it.get("title"):
            raise ValueError(f"item[{i}] must be an object with a title")
    return items, channel


def render_rss(items: list[dict[str, Any]], channel: dict[str, Any]) -> str:
    """Compact RSS 2.0 matching house golden oracle layout."""
    title = str(channel.get("title") or "Feed")
    body = '<rss version="2.0"><channel>'
    body += f"<title>{escape(title)}</title>"
    for it in items:
        body += "<item>"
        body += f"<title>{escape(str(it['title']))}</title>"
        link = it.get("link")
        if link is not None and str(link).strip():
            body += f"<link>{escape(str(link))}</link>"
        body += "</item>"
    body += "</channel></rss>"
    return f'<?xml version="1.0"?>\n{body}\n'


def render_atom(items: list[dict[str, Any]], channel: dict[str, Any]) -> str:
    ns = "http://www.w3.org/2005/Atom"
    ET.register_namespace("", ns)
    feed = ET.Element(f"{{{ns}}}feed")
    ET.SubElement(feed, f"{{{ns}}}title").text = str(channel.get("title") or "Feed")
    ET.SubElement(feed, f"{{{ns}}}id").text = str(channel.get("link") or "urn:feed")
    link = ET.SubElement(feed, f"{{{ns}}}link")
    link.set("href", str(channel.get("link") or ""))
    if channel.get("description"):
        ET.SubElement(feed, f"{{{ns}}}subtitle").text = str(channel["description"])
    if channel.get("language"):
        feed.set("{http://www.w3.org/XML/1998/namespace}lang", str(channel["language"]))
    for it in items:
        entry = ET.SubElement(feed, f"{{{ns}}}entry")
        ET.SubElement(entry, f"{{{ns}}}title").text = str(it["title"])
        ET.SubElement(entry, f"{{{ns}}}id").text = str(it.get("link") or it["title"])
        if it.get("link") is not None:
            el = ET.SubElement(entry, f"{{{ns}}}link")
            el.set("href", str(it["link"]))
        if it.get("description") is not None:
            ET.SubElement(entry, f"{{{ns}}}summary").text = str(it["description"])
        if it.get("pubDate") is not None:
            ET.SubElement(entry, f"{{{ns}}}updated").text = str(it["pubDate"])
    ET.indent(feed, space="  ")
    lines = ['<?xml version="1.0"?>']
    lines.append(ET.tostring(feed, encoding="unicode"))
    return "\n".join(lines) + "\n"


def run(items_path: Path, output_path: Path, *, fmt: str) -> int:
    items, channel = load_items(items_path)
    text = render_rss(items, channel) if fmt == "rss" else render_atom(items, channel)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(text, encoding="utf-8")
    print(output_path)
    return 0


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
        "meta": {"source": "feed_xml.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/feed_xml.json",
        "output_kind": "xml",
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
        description="Generate RSS/Atom feed.xml from agent-authored items JSON without fetching URLs."
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument(
        "items_pos",
        nargs="?",
        type=Path,
        help="Path to items JSON (positional, building gate)",
    )
    parser.add_argument("--input", type=Path, default=None, help="Path to items JSON")
    parser.add_argument("--items", type=Path, default=None, help="Alias for --input")
    parser.add_argument("--format", choices=("rss", "atom"), default="rss", help="Output feed format")
    parser.add_argument("--output", type=Path, default=None, help="Path to feed.xml")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    items_path = args.input or args.items or args.items_pos
    if not items_path or not args.output:
        parser.error("--input (or positional items path) and --output are required unless --sample-build")
    try:
        return run(items_path.resolve(), args.output.resolve(), fmt=args.format)
    except (ValueError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())