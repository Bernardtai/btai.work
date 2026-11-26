#!/usr/bin/env python3
"""Generate outline.json from a single Markdown file (ATX headings only)."""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "markdown_outline"
EVAL_FORMAT = "btai-house-eval/1"
SCHEMA = "markdown_outline/1"

HEADING_RE = re.compile(r"^(#{1,6})\s+(.*?)\s*#*\s*$")
FRONTMATTER_RE = re.compile(r"\A---\s*\n(.*?)\n---\s*\n", re.DOTALL)
_OUT_OF_SCOPE_FRONTMATTER_RES = (
    re.compile(r"\btranslate_titles\s*:\s*\S", re.IGNORECASE),
    re.compile(r"\b(?:rewrite_titles|translate_body|rewrite_headings)\s*:\s*\S", re.IGNORECASE),
)
OUT_OF_SCOPE_TRANSLATE = (
    "out of scope: translate_titles is not supported; "
    "only TOC and anchors are emitted without modifying headings"
)


def slug_anchor(title: str) -> str:
    """BTAI anchor subset: lowercase, strip punctuation, whitespace to hyphen."""
    s = title.strip().lower()
    s = re.sub(r"[^\w\u4e00-\u9fff\s-]", "", s)
    s = re.sub(r"\s+", "-", s)
    return s or "section"


def scan_headings(text: str) -> list[dict[str, Any]]:
    headings: list[dict[str, Any]] = []
    for line in text.splitlines():
        match = HEADING_RE.match(line)
        if not match:
            continue
        level = len(match.group(1))
        title = match.group(2).strip()
        headings.append({"level": level, "title": title})
    return headings


def assign_anchors(headings: list[dict[str, Any]], *, duplicate_suffix: bool) -> list[dict[str, Any]]:
    seen: dict[str, int] = {}
    out: list[dict[str, Any]] = []
    for heading in headings:
        base = slug_anchor(heading["title"])
        if duplicate_suffix:
            if base in seen:
                seen[base] += 1
                anchor = f"{base}-{seen[base]}"
            else:
                seen[base] = 0
                anchor = base
        else:
            anchor = base
        out.append({**heading, "anchor": anchor})
    return out


def build_outline_payload(headings: list[dict[str, Any]]) -> dict[str, Any]:
    return {"schema": SCHEMA, "items": headings}


def split_frontmatter(text: str) -> tuple[str | None, str]:
    match = FRONTMATTER_RE.match(text)
    if not match:
        return None, text
    return match.group(1), text[match.end() :]


def out_of_scope_from_frontmatter(frontmatter: str | None) -> str | None:
    if not frontmatter:
        return None
    if any(rx.search(frontmatter) for rx in _OUT_OF_SCOPE_FRONTMATTER_RES):
        return OUT_OF_SCOPE_TRANSLATE
    return None


def write_reject(output_path: Path, message: str) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message, ok=False)
    except ImportError:
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True)
            + "\n",
            encoding="utf-8",
        )


def _reject_exit(output_path: Path, message: str) -> int:
    write_reject(output_path, message)
    print(f"rejected: {message}", file=sys.stderr)
    return 1


def _reject_non_markdown(text: str, path: Path) -> str | None:
    stripped = text.lstrip()
    if stripped.startswith("{") or stripped.startswith("["):
        return "JSON input is not Markdown outline source"
    if path.suffix.lower() in {".csv", ".tsv", ".json"}:
        return f"Unsupported input extension for Markdown outline: {path.suffix}"
    if not HEADING_RE.search(text):
        first = stripped.splitlines()[0] if stripped else ""
        if "," in first and not first.lstrip().startswith("#"):
            return "Input looks like CSV/table data, not ATX Markdown headings"
    return None


def run(input_path: Path, output_path: Path, *, encoding: str = "utf-8", duplicate_suffix: bool = True) -> int:
    if not input_path.is_file():
        print(f"Input not found: {input_path}", file=sys.stderr)
        return 2
    text = input_path.read_text(encoding=encoding)
    frontmatter, body = split_frontmatter(text)
    scope_reject = out_of_scope_from_frontmatter(frontmatter)
    if scope_reject:
        return _reject_exit(output_path, scope_reject)
    reject = _reject_non_markdown(body, input_path)
    if reject:
        return _reject_exit(output_path, reject)
    raw = scan_headings(body)
    items = assign_anchors(raw, duplicate_suffix=duplicate_suffix)
    body = build_outline_payload(items)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(output_path)
    return 0


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(12):
        for marker in (
            cur / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample",
            cur / "samples" / WORKFLOW_ID / "sample",
        ):
            if marker.is_dir():
                return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    raise SystemExit("cannot find repo root")


def _ensure_btai_core_importable(repo_root: Path) -> None:
    core_src = repo_root / "packages" / "btai-core" / "src"
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src))


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    try:
        from btai_core.btai_tool.house_workflow_runtime_paths import resolve_building_artifacts_dir

        eval_path = resolve_building_artifacts_dir(WORKFLOW_ID, repo_root=repo_root) / "eval.json"
    except ImportError:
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
        "meta": {"source": "markdown_outline.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/markdown_outline.json",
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
    parser = argparse.ArgumentParser(description="Generate TOC outline.json from one Markdown file.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument(
        "markdown",
        nargs="?",
        type=Path,
        help="Input Markdown file path",
    )
    parser.add_argument("--input", type=Path, default=None, help="Input Markdown file (building gate)")
    parser.add_argument("--output", type=Path, default=None, help="Output outline.json path")
    parser.add_argument("--out", type=Path, default=None, help="Alias for --output")
    parser.add_argument("--encoding", default="utf-8", help="Input encoding")
    parser.add_argument(
        "--no-duplicate-suffix",
        action="store_true",
        help="Disable -N suffix for duplicate anchors",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    input_path = args.input or args.markdown
    output_path = args.output or args.out
    if not input_path or not output_path:
        parser.error("input markdown and --output are required unless --sample-build")

    return run(
        input_path.resolve(),
        output_path.resolve(),
        encoding=args.encoding,
        duplicate_suffix=not args.no_duplicate_suffix,
    )


if __name__ == "__main__":
    raise SystemExit(main())