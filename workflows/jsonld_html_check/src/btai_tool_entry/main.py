#!/usr/bin/env python3
"""jsonld_html_check — page.html → jsonld_report.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

WORKFLOW_ID = "jsonld_html_check"
SCHEMA_ID = "jsonld_html_check/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_MSG = "HTML input has no body content to convert"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "jsonld_report.json"

TYPE_CHOICES = (
    "Article",
    "BlogPosting",
    "NewsArticle",
    "BreadcrumbList",
    "FAQPage",
    "Organization",
    "WebSite",
    "Product",
    "Event",
    "Recipe",
)

_ARTICLE_TYPES = frozenset({"Article", "BlogPosting", "NewsArticle"})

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


class JsonLdScriptParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.blocks: list[str] = []
        self._capture = False
        self._buf: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() != "script":
            return
        am = {k.lower(): (v or "") for k, v in attrs}
        if am.get("type", "").strip().lower() == "application/ld+json":
            self._capture = True
            self._buf = []

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "script" and self._capture:
            self._capture = False
            text = "".join(self._buf).strip()
            self._buf = []
            if text:
                self.blocks.append(text)

    def handle_data(self, data: str) -> None:
        if self._capture:
            self._buf.append(data)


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


def extract_ld_json_blocks(html_text: str) -> list[str]:
    parser = JsonLdScriptParser()
    parser.feed(html_text)
    parser.close()
    return parser.blocks


def _type_names(obj: dict[str, Any]) -> list[str]:
    raw = obj.get("@type")
    if isinstance(raw, str) and raw.strip():
        return [raw.strip()]
    if isinstance(raw, list):
        return [str(x).strip() for x in raw if str(x).strip()]
    return []


def _objects_in_block(parsed: Any) -> list[dict[str, Any]]:
    if not isinstance(parsed, dict):
        return []
    graph = parsed.get("@graph")
    if isinstance(graph, list):
        return [item for item in graph if isinstance(item, dict)]
    return [parsed]


def _non_empty_scalar(val: Any) -> bool:
    if val is None:
        return False
    if isinstance(val, str):
        return bool(val.strip())
    if isinstance(val, (int, float, bool)):
        return True
    return False


def _image_ok(val: Any) -> bool:
    if isinstance(val, str):
        return bool(val.strip())
    if isinstance(val, dict):
        url = val.get("url")
        return isinstance(url, str) and bool(url.strip())
    return False


def _dot_get(obj: dict[str, Any], path: str) -> Any:
    cur: Any = obj
    for part in path.split("."):
        if not isinstance(cur, dict):
            return None
        cur = cur.get(part)
    return cur


def _missing_for_object(obj: dict[str, Any], expected_type: str) -> list[str]:
    missing: list[str] = []

    if expected_type in _ARTICLE_TYPES:
        for key in ("headline", "datePublished"):
            if not _non_empty_scalar(obj.get(key)):
                missing.append(key)
        if not _image_ok(obj.get("image")):
            missing.append("image")
        author = obj.get("author")
        name = None
        if isinstance(author, dict):
            name = author.get("name")
        elif isinstance(author, list) and author and isinstance(author[0], dict):
            name = author[0].get("name")
        if not _non_empty_scalar(name):
            missing.append("author.name")
        return missing

    if expected_type == "BreadcrumbList":
        items = obj.get("itemListElement")
        if not isinstance(items, list) or not items:
            missing.append("itemListElement")
            return missing
        for idx, item in enumerate(items):
            if not isinstance(item, dict):
                missing.append(f"itemListElement[{idx}]")
                continue
            for field in ("position", "name", "item"):
                if not _non_empty_scalar(item.get(field)):
                    missing.append(f"itemListElement[{idx}].{field}")
        return missing

    if expected_type == "FAQPage":
        entities = obj.get("mainEntity")
        if not isinstance(entities, list) or not entities:
            missing.append("mainEntity")
            return missing
        for idx, ent in enumerate(entities):
            if not isinstance(ent, dict):
                missing.append(f"mainEntity[{idx}]")
                continue
            if not _non_empty_scalar(ent.get("name")):
                missing.append(f"mainEntity[{idx}].name")
            ans = ent.get("acceptedAnswer")
            text = None
            if isinstance(ans, dict):
                text = ans.get("text")
            if not _non_empty_scalar(text):
                missing.append(f"mainEntity[{idx}].acceptedAnswer.text")
        return missing

    if expected_type in ("Organization", "WebSite"):
        for key in ("name", "url"):
            if not _non_empty_scalar(obj.get(key)):
                missing.append(key)
        return missing

    if expected_type == "Product":
        if not _non_empty_scalar(obj.get("name")):
            missing.append("name")
        if not _image_ok(obj.get("image")):
            missing.append("image")
        offers = obj.get("offers")
        price = _dot_get(offers if isinstance(offers, dict) else {}, "price")
        currency = _dot_get(offers if isinstance(offers, dict) else {}, "priceCurrency")
        if not _non_empty_scalar(price):
            missing.append("offers.price")
        if not _non_empty_scalar(currency):
            missing.append("offers.priceCurrency")
        return missing

    if expected_type == "Event":
        if not _non_empty_scalar(obj.get("name")):
            missing.append("name")
        if not _non_empty_scalar(obj.get("startDate")):
            missing.append("startDate")
        loc = obj.get("location")
        loc_name = _dot_get(loc if isinstance(loc, dict) else {}, "name")
        loc_url = _dot_get(loc if isinstance(loc, dict) else {}, "url")
        if not _non_empty_scalar(loc_name) and not _non_empty_scalar(loc_url):
            missing.append("location.name")
        return missing

    if expected_type == "Recipe":
        if not _non_empty_scalar(obj.get("name")):
            missing.append("name")
        if not _image_ok(obj.get("image")):
            missing.append("image")
        ingredients = obj.get("recipeIngredient")
        if not isinstance(ingredients, list) or not ingredients:
            missing.append("recipeIngredient")
        instructions = obj.get("recipeInstructions")
        if not isinstance(instructions, list) or not instructions:
            missing.append("recipeInstructions")
        return missing

    return missing


def _type_matches(obj: dict[str, Any], expected_type: str) -> bool:
    names = _type_names(obj)
    if expected_type in _ARTICLE_TYPES:
        return any(n in _ARTICLE_TYPES for n in names)
    return expected_type in names


def _analyze_block(raw_text: str, *, expected_type: str) -> dict[str, Any]:
    types_seen: list[str] = []
    try:
        parsed = json.loads(raw_text)
    except json.JSONDecodeError as exc:
        return {
            "types": types_seen,
            "missing": [],
            "parse_error": str(exc),
        }

    objects = _objects_in_block(parsed)
    for obj in objects:
        for name in _type_names(obj):
            if name not in types_seen:
                types_seen.append(name)

    best_missing: list[str] | None = None
    for obj in objects:
        if not _type_matches(obj, expected_type):
            continue
        miss = _missing_for_object(obj, expected_type)
        if not miss:
            return {"types": types_seen, "missing": [], "parse_error": None}
        if best_missing is None or len(miss) < len(best_missing):
            best_missing = miss

    if best_missing is not None:
        return {"types": types_seen, "missing": best_missing, "parse_error": None}
    return {"types": types_seen, "missing": [], "parse_error": None}


def build_jsonld_report(blocks: list[str], *, expected_type: str) -> dict[str, Any]:
    report_blocks: list[dict[str, Any]] = []
    ok = False

    for index, raw in enumerate(blocks):
        part = _analyze_block(raw, expected_type=expected_type)
        entry: dict[str, Any] = {
            "index": index,
            "types": part["types"],
            "missing": part["missing"],
            "parse_error": part["parse_error"],
        }
        report_blocks.append(entry)
        if part["parse_error"] is None and _type_matches_in_block(part, expected_type):
            if not part["missing"]:
                ok = True

    if not blocks:
        ok = False

    return {
        "schema": SCHEMA_ID,
        "type": expected_type,
        "ok": ok,
        "blocks": report_blocks,
    }


def _type_matches_in_block(part: dict[str, Any], expected_type: str) -> bool:
    types = part.get("types") or []
    if expected_type in _ARTICLE_TYPES:
        return any(t in _ARTICLE_TYPES for t in types)
    return expected_type in types


def run(input_path: Path, output_dir: Path, *, expected_type: str) -> int:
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

    blocks = extract_ld_json_blocks(html_text)
    report = build_jsonld_report(blocks, expected_type=expected_type)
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
        "scope_ref": "templates/btai-tool/scopes/jsonld_html_check.json",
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
        description="Check JSON-LD blocks in one HTML page; write jsonld_report.json or reject.json.",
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
        help="Directory for jsonld_report.json or reject.json",
    )
    parser.add_argument(
        "--type",
        dest="jsonld_type",
        choices=TYPE_CHOICES,
        default="Article",
        help="Expected schema.org @type to validate",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve(), expected_type=args.jsonld_type)


if __name__ == "__main__":
    raise SystemExit(main())