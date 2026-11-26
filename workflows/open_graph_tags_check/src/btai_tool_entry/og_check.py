#!/usr/bin/env python3
"""open_graph_tags_check — 檢查單頁 HTML 的 Open Graph 必填標籤（approach-direction 契約）。"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

WORKFLOW_ID = "open_graph_tags_check"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA = "open_graph_tags_check/1"
REJECT_MSG = "HTML input has no body content to convert"

PROFILE_REQUIRED: dict[str, list[str]] = {
    "website": ["og:title", "og:type", "og:image", "og:url"],
    "article": ["og:title", "og:type", "og:image", "og:url", "article:published_time"],
}

PROFILE_TYPE: dict[str, str] = {
    "website": "website",
    "article": "article",
}

OPTIONAL_OG = frozenset({"og:description"})


class OGParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.tag_order: list[str] = []
        self.tags: dict[str, str] = {}

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() != "meta":
            return
        attr_map = {k: (v or "") for k, v in attrs}
        prop = attr_map.get("property") or attr_map.get("name")
        if not prop or not (prop.startswith("og:") or prop.startswith("article:")):
            return
        content = attr_map.get("content", "")
        if prop not in self.tags:
            self.tag_order.append(prop)
        self.tags[prop] = content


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


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def _json_text(doc: dict[str, Any]) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=2) + "\n"


def parse_meta_tags(html_text: str) -> dict[str, str]:
    parser = OGParser()
    parser.feed(html_text)
    parser.close()
    return {k: parser.tags[k] for k in parser.tag_order}


def build_report(*, profile: str, tag_map: dict[str, str]) -> dict[str, Any]:
    required = list(PROFILE_REQUIRED.get(profile, PROFILE_REQUIRED["website"]))
    missing: list[str] = []
    present: dict[str, str] = dict(tag_map)
    optional_present: dict[str, str] = {}

    for tag in required:
        val = tag_map.get(tag, "")
        if not str(val).strip():
            missing.append(tag)

    for tag in OPTIONAL_OG:
        val = tag_map.get(tag, "")
        if str(val).strip():
            optional_present[tag] = val

    type_expected = PROFILE_TYPE.get(profile, "website")
    type_actual = str(tag_map.get("og:type", "")).strip()
    type_ok = type_actual == type_expected

    ok = not missing and type_ok

    return {
        "schema": SCHEMA,
        "profile": profile,
        "ok": ok,
        "required": required,
        "missing": missing,
        "present": present,
        "optional_present": optional_present,
    }


def run(input_path: Path, output_dir: Path, *, profile: str) -> int:
    if not input_path.is_file():
        write_reject(output_dir, REJECT_MSG)
        print(f"rejected: {REJECT_MSG}", file=sys.stderr)
        return 1

    try:
        html_text = input_path.read_text(encoding="utf-8")
    except OSError as exc:
        write_reject(output_dir, REJECT_MSG)
        print(str(exc), file=sys.stderr)
        return 1

    try:
        validate_body_content(html_text)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 1

    tag_map = parse_meta_tags(html_text)
    report = build_report(profile=profile, tag_map=tag_map)
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "og_report.json").write_text(_json_text(report), encoding="utf-8")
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
        "meta": {"source": "og_check.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/open_graph_tags_check.json",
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
    parser = argparse.ArgumentParser(description="Check Open Graph required tags in one HTML page.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to page.html")
    parser.add_argument("--output-dir", type=Path, default=None, help="Directory for og_report.json or reject.json")
    parser.add_argument(
        "--profile",
        choices=("website", "article"),
        default="website",
        help="Open Graph profile (website or article)",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve(), profile=args.profile)


if __name__ == "__main__":
    raise SystemExit(main())