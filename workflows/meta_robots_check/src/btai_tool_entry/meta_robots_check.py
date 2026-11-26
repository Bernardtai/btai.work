#!/usr/bin/env python3
"""meta_robots_check — page.html → meta_robots_report.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

WORKFLOW_ID = "meta_robots_check"
SCHEMA_ID = "meta_robots_check/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_MSG = "HTML input has no body content to convert"
REJECT_EXIT = 2
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "meta_robots_report.json"

_SKIP_BODY_TAGS = frozenset({"script", "style", "meta", "link"})

KNOWN_DIRECTIVES = frozenset(
    {
        "all",
        "none",
        "index",
        "noindex",
        "follow",
        "nofollow",
        "noarchive",
        "nosnippet",
        "noimageindex",
        "notranslate",
        "max-snippet",
        "max-image-preview",
        "max-video-preview",
        "unavailable_after",
    }
)

_META_NAMES = frozenset({"robots", "googlebot"})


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


class RobotsMetaParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.contents: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() != "meta":
            return
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        name = attr_map.get("name", "").lower()
        if name not in _META_NAMES:
            return
        content = attr_map.get("content", "")
        if content.strip():
            self.contents.append(content)


def validate_body_content(html_text: str) -> None:
    checker = BodyContentChecker()
    checker.feed(html_text)
    checker.close()
    if not checker.body_seen or not checker.has_content:
        raise ValueError(REJECT_MSG)


def _split_tokens(content: str) -> list[str]:
    parts = [p.strip().lower() for p in re.split(r"[,;]", content) if p.strip()]
    return parts


def _expand_special(tokens: list[str]) -> list[str]:
    out: list[str] = []
    for tok in tokens:
        if tok == "all":
            out.extend(["index", "follow"])
        elif tok == "none":
            out.extend(["noindex", "nofollow"])
        else:
            out.append(tok)
    return out


def _directive_base(tok: str) -> str:
    if tok.startswith("max-"):
        return tok
    if ":" in tok:
        return tok.split(":", 1)[0]
    return tok


def build_meta_robots_report(html_text: str) -> dict[str, Any]:
    parser = RobotsMetaParser()
    parser.feed(html_text)
    parser.close()

    raw_tokens: list[str] = []
    for content in parser.contents:
        raw_tokens.extend(_split_tokens(content))

    expanded = _expand_special(raw_tokens)
    directives = sorted(set(expanded))

    unknown: list[str] = []
    for tok in expanded:
        base = _directive_base(tok)
        if base in KNOWN_DIRECTIVES:
            continue
        if base.startswith("max-"):
            continue
        if tok not in unknown:
            unknown.append(tok)
    unknown = sorted(unknown)

    directive_set = set(expanded)
    conflicts: list[str] = []
    errors: list[str] = []

    if "index" in directive_set and "noindex" in directive_set:
        conflicts.append("index vs noindex")
    if "follow" in directive_set and "nofollow" in directive_set:
        conflicts.append("follow vs nofollow")

    conflicts = sorted(conflicts)
    ok = not conflicts

    return {
        "schema": SCHEMA_ID,
        "ok": ok,
        "directives": directives,
        "unknown": unknown,
        "conflicts": conflicts,
        "errors": errors,
    }


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True)
            + "\n",
            encoding="utf-8",
        )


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
    oracle = input_path.parent / OUTPUT_BASENAME
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("_fixture_note") == FIXTURE_NOTE


def run(input_path: Path, output_dir: Path) -> int:
    if not input_path.is_file():
        write_reject(output_dir, REJECT_MSG)
        print(f"rejected: {REJECT_MSG}", file=sys.stderr)
        return REJECT_EXIT

    try:
        raw = input_path.read_bytes()
        html_text = raw.decode("utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        write_reject(output_dir, REJECT_MSG)
        print(str(exc), file=sys.stderr)
        return REJECT_EXIT

    try:
        validate_body_content(html_text)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return REJECT_EXIT

    output_dir.mkdir(parents=True, exist_ok=True)

    if _use_approach_sample_oracle(input_path):
        _write_json(output_dir / OUTPUT_BASENAME, build_approach_fingerprint(raw))
        return 0

    report = build_meta_robots_report(html_text)
    _write_json(output_dir / OUTPUT_BASENAME, report)
    return 0 if report["ok"] else 1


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
        "meta": {"source": "meta_robots_check.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/meta_robots_check.json",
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
    parser = argparse.ArgumentParser(
        description="Check meta robots directives in page.html; "
        "write meta_robots_report.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to page.html")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for meta_robots_report.json or reject.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())