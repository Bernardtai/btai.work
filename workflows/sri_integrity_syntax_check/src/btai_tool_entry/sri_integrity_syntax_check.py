#!/usr/bin/env python3
"""sri_integrity_syntax_check — page.html → sri_report.json or reject.json."""
from __future__ import annotations

import argparse
import base64
import binascii
import json
import re
import sys
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

WORKFLOW_ID = "sri_integrity_syntax_check"
SCHEMA_ID = "sri_integrity_syntax_check/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_MSG = "HTML input has no body content to convert"
OUTPUT_BASENAME = "sri_report.json"

_DIGEST_LEN = {"sha256": 32, "sha384": 48, "sha512": 64}
_VALID_CROSSORIGIN = frozenset({"anonymous", "use-credentials"})
_TOKEN_RE = re.compile(r"^(sha256|sha384|sha512)-(.+)$", re.IGNORECASE)


class BodyPresenceChecker(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.body_seen = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() == "body":
            self.body_seen = True


class SriElementParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.elements: list[dict[str, Any]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if t == "script" and attr_map.get("src", "").strip() and "integrity" in attr_map:
            self.elements.append({"tag": "script", "attrs": attr_map})
            return
        if t != "link":
            return
        rel_tokens = {p.lower() for p in attr_map.get("rel", "").split() if p}
        if "stylesheet" not in rel_tokens:
            return
        if not attr_map.get("href", "").strip() or "integrity" not in attr_map:
            return
        self.elements.append({"tag": "link", "attrs": attr_map})


def validate_html_has_body(html_text: str) -> None:
    checker = BodyPresenceChecker()
    checker.feed(html_text)
    checker.close()
    if not checker.body_seen:
        raise ValueError(REJECT_MSG)


def _validate_token(token: str) -> list[str]:
    errors: list[str] = []
    m = _TOKEN_RE.match(token.strip())
    if not m:
        errors.append("bad_token")
        return errors

    algo = m.group(1).lower()
    digest_b64 = m.group(2)
    expected_len = _DIGEST_LEN.get(algo)
    if expected_len is None:
        errors.append("bad_algorithm")
        return errors

    try:
        digest = base64.b64decode(digest_b64, validate=True)
    except (binascii.Error, ValueError):
        errors.append("bad_base64")
        return errors

    if len(digest) != expected_len:
        errors.append("bad_digest_length")
    return errors


def _validate_integrity_element(attrs: dict[str, str]) -> tuple[list[str], list[str], list[str]]:
    integrity_raw = attrs.get("integrity", "").strip()
    tokens = [t for t in integrity_raw.split() if t]
    crossorigin = attrs.get("crossorigin", "").strip().lower()

    errors: list[str] = []
    if crossorigin not in _VALID_CROSSORIGIN:
        errors.append("missing_crossorigin")

    if not tokens:
        errors.append("empty_integrity")
        return tokens, errors, []

    token_errors: list[str] = []
    seen: set[str] = set()
    for tok in tokens:
        if tok in seen:
            token_errors.append("duplicate_token")
            continue
        seen.add(tok)
        token_errors.extend(_validate_token(tok))

    # Deduplicate while preserving order.
    merged: list[str] = []
    for code in errors + token_errors:
        if code not in merged:
            merged.append(code)
    return tokens, merged, tokens


def build_sri_report(html_text: str) -> dict[str, Any]:
    parser = SriElementParser()
    parser.feed(html_text)
    parser.close()

    items: list[dict[str, Any]] = []
    for idx, elem in enumerate(parser.elements):
        algorithms, errors, tokens = _validate_integrity_element(elem["attrs"])
        item_ok = not errors
        items.append(
            {
                "element_index": idx,
                "tag": elem["tag"],
                "algorithms": algorithms if algorithms else tokens,
                "ok": item_ok,
                "errors": errors,
            }
        )

    ok = all(item["ok"] for item in items) if items else True
    return {"schema": SCHEMA_ID, "ok": ok, "items": items}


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
    report = build_sri_report(html_text)
    _write_json(output_dir / OUTPUT_BASENAME, report)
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
        "meta": {"source": "sri_integrity_syntax_check.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/sri_integrity_syntax_check.json",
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
        description="Check Subresource Integrity attribute syntax on script[src] and "
        "link[rel=stylesheet][href]; write sri_report.json or reject.json.",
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
        help="Directory for sri_report.json or reject.json",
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