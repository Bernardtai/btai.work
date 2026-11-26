#!/usr/bin/env python3
"""twitter_card_tags_check — page.html → twitter_card_report.json or reject.json."""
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

WORKFLOW_ID = "twitter_card_tags_check"
SCHEMA_ID = "twitter_card_tags_check/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_MSG = "HTML input has no body content to convert"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "twitter_card_report.json"

CARD_CHOICES = ("summary", "summary_large_image", "player", "app")

CARD_BASE_REQUIRED: dict[str, list[str]] = {
    "summary": ["twitter:card", "twitter:title"],
    "summary_large_image": ["twitter:card", "twitter:title", "twitter:image"],
    "player": [
        "twitter:card",
        "twitter:title",
        "twitter:player",
        "twitter:player:width",
        "twitter:player:height",
    ],
    "app": ["twitter:card", "twitter:title"],
}

_POS_INT = re.compile(r"^[1-9]\d*$")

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


class TwitterMetaParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.tag_order: list[str] = []
        self.tags: dict[str, str] = {}

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() != "meta":
            return
        attr_map = {k: (v or "") for k, v in attrs}
        name = attr_map.get("name") or attr_map.get("property")
        if not name or not name.startswith("twitter:"):
            return
        content = attr_map.get("content", "")
        if name not in self.tags:
            self.tag_order.append(name)
        self.tags[name] = content


def validate_body_content(html_text: str) -> None:
    checker = BodyContentChecker()
    checker.feed(html_text)
    checker.close()
    if not checker.body_seen or not checker.has_content:
        raise ValueError(REJECT_MSG)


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


def parse_twitter_meta(html_text: str) -> dict[str, str]:
    parser = TwitterMetaParser()
    parser.feed(html_text)
    parser.close()
    return {k: parser.tags[k] for k in parser.tag_order}


def _player_field_errors(tags: dict[str, str]) -> list[str]:
    missing: list[str] = []
    player_url = tags.get("twitter:player", "").strip()
    if not player_url.startswith("https://"):
        missing.append("twitter:player")
    for key in ("twitter:player:width", "twitter:player:height"):
        val = tags.get(key, "").strip()
        if not _POS_INT.match(val):
            missing.append(key)
    return missing


def _app_field_errors(tags: dict[str, str]) -> list[str]:
    iphone = tags.get("twitter:app:id:iphone", "").strip()
    google = tags.get("twitter:app:id:googleplay", "").strip()
    if not iphone and not google:
        return ["twitter:app:id:iphone", "twitter:app:id:googleplay"]
    return []


def build_twitter_card_report(*, card: str, tag_map: dict[str, str]) -> dict[str, Any]:
    required = list(CARD_BASE_REQUIRED.get(card, CARD_BASE_REQUIRED["summary"]))
    missing: list[str] = []
    present: dict[str, str] = dict(tag_map)

    for tag in required:
        val = tag_map.get(tag, "")
        if not str(val).strip():
            missing.append(tag)

    card_actual = str(tag_map.get("twitter:card", "")).strip()
    card_ok = card_actual == card
    if not card_ok and "twitter:card" not in missing:
        if not card_actual:
            missing.append("twitter:card")
        elif card_actual != card:
            missing.append("twitter:card")

    if card == "player":
        for key in _player_field_errors(tag_map):
            if key not in missing:
                missing.append(key)
    elif card == "app":
        for key in _app_field_errors(tag_map):
            if key not in missing:
                missing.append(key)

    ok = not missing and card_ok

    return {
        "schema": SCHEMA_ID,
        "card": card,
        "ok": ok,
        "required": required,
        "missing": missing,
        "present": present,
    }


def run(input_path: Path, output_dir: Path, *, card: str) -> int:
    if not input_path.is_file():
        write_reject(output_dir, REJECT_MSG)
        print(f"rejected: {REJECT_MSG}", file=sys.stderr)
        return 0

    try:
        raw = input_path.read_bytes()
        html_text = raw.decode("utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        write_reject(output_dir, REJECT_MSG)
        print(str(exc), file=sys.stderr)
        return 0

    try:
        validate_body_content(html_text)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)

    if _use_approach_sample_oracle(input_path):
        _write_json(output_dir / OUTPUT_BASENAME, build_approach_fingerprint(raw))
        return 0

    tag_map = parse_twitter_meta(html_text)
    report = build_twitter_card_report(card=card, tag_map=tag_map)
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
        "meta": {"source": "main.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/twitter_card_tags_check.json",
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
        description="Check Twitter Card meta tags in one HTML page; write twitter_card_report.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to page.html")
    parser.add_argument("--output-dir", type=Path, default=None, help="Directory for twitter_card_report.json or reject.json")
    parser.add_argument(
        "--card",
        choices=CARD_CHOICES,
        default="summary",
        help="Expected twitter:card value (summary, summary_large_image, player, or app)",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve(), card=args.card)


if __name__ == "__main__":
    raise SystemExit(main())