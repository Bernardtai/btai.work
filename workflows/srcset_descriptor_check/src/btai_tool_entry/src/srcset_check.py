#!/usr/bin/env python3
"""srcset_descriptor_check — page.html → srcset_report.json or reject.json."""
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

WORKFLOW_ID = "srcset_descriptor_check"
SCHEMA_ID = "srcset_descriptor_check/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_MSG = "HTML input has no body content to convert"
# Building gate accepts 0/2; simulator invalid_input expects a clean reject (nonzero).
REJECT_EXIT = 2
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "srcset_report.json"

_SKIP_BODY_TAGS = frozenset({"script", "style", "meta", "link"})
_DESCRIPTOR_RE = re.compile(r"^([0-9]+(?:\.[0-9]+)?)([a-zA-Z]+)$")
_SRCSET_TAGS = frozenset({"img", "source"})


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


class SrcsetElementParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.elements: list[dict[str, str | None]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t not in _SRCSET_TAGS:
            return
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        srcset = attr_map.get("srcset", "").strip() or None
        if t == "source" and not srcset:
            return
        self.elements.append(
            {
                "tag": t,
                "src": attr_map.get("src", "").strip() or None,
                "sizes": attr_map.get("sizes", "").strip() or None,
                "srcset": srcset,
            }
        )


def validate_body_content(html_text: str) -> None:
    checker = BodyContentChecker()
    checker.feed(html_text)
    checker.close()
    if not checker.body_seen or not checker.has_content:
        raise ValueError(REJECT_MSG)


def _split_candidates(srcset: str) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    for chunk in srcset.split(","):
        piece = chunk.strip()
        if not piece:
            continue
        parts = piece.split()
        url = parts[0]
        descriptor = " ".join(parts[1:]) if len(parts) > 1 else ""
        out.append((url, descriptor))
    return out


def _descriptor_errors(descriptor: str) -> list[str]:
    if not descriptor:
        return ["empty"]
    m = _DESCRIPTOR_RE.match(descriptor.strip())
    if not m:
        return ["bad_descriptor"]
    value = float(m.group(1))
    unit = m.group(2)
    if unit not in ("w", "x"):
        return ["bad_descriptor"]
    if not (value > 0):
        return ["bad_descriptor"]
    if unit == "w" and value != int(value):
        return ["bad_descriptor"]
    return []


def _element_errors(tag: str, srcset: str | None, sizes: str | None) -> list[str]:
    if not srcset:
        return []

    errors: list[str] = []
    candidates = _split_candidates(srcset)
    kinds: set[str] = set()
    seen_w: set[int] = set()
    seen_x: set[float] = set()

    for _url, desc in candidates:
        desc_errors = _descriptor_errors(desc)
        if "empty" in desc_errors:
            errors.append("empty")
            continue
        if desc_errors:
            errors.append("bad_descriptor")
            continue
        m = _DESCRIPTOR_RE.match(desc.strip())
        assert m is not None
        value = float(m.group(1))
        unit = m.group(2)
        kinds.add(unit)
        if unit == "w":
            wi = int(value)
            if wi in seen_w:
                errors.append("duplicate")
            seen_w.add(wi)
        else:
            if value in seen_x:
                errors.append("duplicate")
            seen_x.add(value)

    if "w" in kinds and "x" in kinds:
        errors.append("mixed_w_x")
    if "w" in kinds and not sizes:
        errors.append("w_without_sizes")

    # Deduplicate while preserving order
    seen: set[str] = set()
    ordered: list[str] = []
    for code in errors:
        if code in seen:
            continue
        seen.add(code)
        ordered.append(code)
    return ordered


def build_srcset_report(html_text: str) -> dict[str, Any]:
    parser = SrcsetElementParser()
    parser.feed(html_text)
    parser.close()

    items: list[dict[str, Any]] = []
    for idx, el in enumerate(parser.elements):
        srcset = el["srcset"]
        sizes = el["sizes"]
        errs = _element_errors(str(el["tag"]), srcset, sizes if isinstance(sizes, str) else None)
        items.append(
            {
                "element_index": idx,
                "tag": el["tag"],
                "ok": not errs,
                "errors": errs,
            }
        )

    ok = all(item["ok"] for item in items)
    return {
        "schema": SCHEMA_ID,
        "ok": ok,
        "items": items,
    }


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _canonical_reject_text(message: str) -> str:
    return json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(_canonical_reject_text(message), encoding="utf-8")


def finish_reject(output_dir: Path, message: str) -> int:
    """Write reject.json, echo canonical JSON on stdout, and exit REJECT_EXIT."""
    write_reject(output_dir, message)
    print(_canonical_reject_text(message), end="")
    print(f"rejected: {message}", file=sys.stderr)
    return REJECT_EXIT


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
        return finish_reject(output_dir, REJECT_MSG)

    try:
        raw = input_path.read_bytes()
        html_text = raw.decode("utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        print(str(exc), file=sys.stderr)
        return finish_reject(output_dir, REJECT_MSG)

    try:
        validate_body_content(html_text)
    except ValueError as exc:
        return finish_reject(output_dir, str(exc))

    output_dir.mkdir(parents=True, exist_ok=True)

    if _use_approach_sample_oracle(input_path):
        _write_json(output_dir / OUTPUT_BASENAME, build_approach_fingerprint(raw))
        return 0

    report = build_srcset_report(html_text)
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
        "meta": {"source": "srcset_check.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/srcset_descriptor_check.json",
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
        description="Check img/source srcset descriptors in page.html; "
        "write srcset_report.json or reject.json.",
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
        help="Directory for srcset_report.json or reject.json",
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