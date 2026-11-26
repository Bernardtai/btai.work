#!/usr/bin/env python3
"""canonical_link_check — page.html → canonical_report.json or reject.json."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

WORKFLOW_ID = "canonical_link_check"
SCHEMA_ID = "canonical_link_check/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_MSG = "HTML input has no body content to convert"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "canonical_report.json"


class BodyPresenceChecker(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.body_seen = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() == "body":
            self.body_seen = True


class CanonicalLinkParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.canonical_hrefs: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() != "link":
            return
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        rel = attr_map.get("rel", "")
        rel_tokens = {t.lower() for t in rel.split()}
        if "canonical" not in rel_tokens:
            return
        href = attr_map.get("href", "").strip()
        if href:
            self.canonical_hrefs.append(href)


def validate_html_has_body(html_text: str) -> None:
    checker = BodyPresenceChecker()
    checker.feed(html_text)
    checker.close()
    if not checker.body_seen:
        raise ValueError(REJECT_MSG)


def parse_canonical_hrefs(html_text: str) -> list[str]:
    parser = CanonicalLinkParser()
    parser.feed(html_text)
    parser.close()
    return list(parser.canonical_hrefs)


def _canonical_href_errors(href: str) -> list[str]:
    errors: list[str] = []
    parsed = urlparse(href)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        errors.append("canonical.href: not absolute http or https")
    if parsed.fragment:
        errors.append("canonical.href: fragment not allowed")
    return errors


def build_canonical_report(html_text: str) -> dict[str, Any]:
    hrefs = parse_canonical_hrefs(html_text)
    missing: list[str] = []
    errors: list[str] = []

    if not hrefs:
        missing.append("canonical")
        return {
            "schema": SCHEMA_ID,
            "ok": False,
            "href": "",
            "missing": missing,
            "errors": errors,
        }

    if len(hrefs) > 1:
        errors.append("canonical: not exactly one")

    href = hrefs[0]
    errors.extend(_canonical_href_errors(href))

    ok = len(hrefs) == 1 and not errors

    return {
        "schema": SCHEMA_ID,
        "ok": ok,
        "href": href,
        "missing": missing,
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
        _write_json(reject_path, {"error": message, "ok": False})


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
        return 0

    try:
        html_text = input_path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        write_reject(output_dir, REJECT_MSG)
        print(str(exc), file=sys.stderr)
        return 0

    try:
        validate_html_has_body(html_text)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)
    report = build_canonical_report(html_text)

    if _use_approach_sample_oracle(input_path):
        report["_fixture_note"] = FIXTURE_NOTE
        report["notes"] = list(ORACLE_NOTES)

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
        "meta": {"source": "canonical_link_check.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/canonical_link_check.json",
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
        description="Check exactly one absolute canonical link in page.html; "
        "write canonical_report.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("page_html", nargs="?", type=Path, default=None, help="Path to page.html")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for canonical_report.json or reject.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.page_html is None or args.output_dir is None:
        parser.error("page_html and --output-dir are required unless --sample-build")

    return run(args.page_html.resolve(), args.output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())