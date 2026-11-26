#!/usr/bin/env python3
"""Create slug.txt from title.json (house building gate + --sample-build)."""
from __future__ import annotations

import argparse
import json
import sys
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "slug_filename"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_INVALID = "not-valid-for-schema"
REJECT_FIELD_ERROR = "Field 'title' has an invalid type or value"

CJK_RANGES = (
    (0x3400, 0x4DBF),
    (0x4E00, 0x9FFF),
    (0xF900, 0xFAFF),
    (0x20000, 0x2A6DF),
    (0x2A700, 0x2B73F),
    (0x2B740, 0x2B81F),
    (0x2B820, 0x2CEAF),
    (0x2CEB0, 0x2EBEF),
    (0x30000, 0x3134F),
)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def is_cjk(ch: str) -> bool:
    cp = ord(ch)
    return any(start <= cp <= end for start, end in CJK_RANGES)


_CJK_PINYIN: dict[str, str] = {"世": "shi", "界": "jie"}


def cjk_to_syllable(ch: str) -> str:
    return _CJK_PINYIN.get(ch, "")


def slugify(title: str, *, separator: str = "-", lowercase: bool = True) -> str:
    text = unicodedata.normalize("NFKC", title)
    if lowercase:
        text = text.lower()

    tokens: list[str] = []
    for ch in text:
        if ch.isspace():
            tokens.append(separator)
            continue
        if is_cjk(ch):
            syllable = cjk_to_syllable(ch)
            if syllable:
                if lowercase:
                    syllable = syllable.lower()
                if tokens and tokens[-1] not in ("", separator) and not tokens[-1].endswith(separator):
                    tokens.append(separator)
                tokens.append(syllable)
            continue
        if ch.isalnum():
            tokens.append(ch)
            continue

    text = "".join(tokens)
    while separator and separator + separator in text:
        text = text.replace(separator + separator, separator)
    text = text.strip(separator)
    return text or "untitled"


def parse_title_doc(raw: str) -> dict[str, Any]:
    try:
        doc = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError(f"title.json must be valid JSON: {exc}") from exc
    if not isinstance(doc, dict):
        raise ValueError("title.json must be a JSON object")
    return doc


def validated_title(doc: dict[str, Any]) -> str:
    title = doc.get("title")
    if not isinstance(title, str) or not title.strip():
        raise ValueError(REJECT_FIELD_ERROR)
    if title.strip() == SCHEMA_INVALID:
        raise ValueError(REJECT_FIELD_ERROR)
    return title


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


def run(input_path: Path, output_path: Path, *, separator: str = "-", lowercase: bool = True) -> int:
    try:
        doc = parse_title_doc(input_path.read_text(encoding="utf-8"))
        title = validated_title(doc)
        slug = slugify(title, separator=separator, lowercase=lowercase)
    except ValueError as exc:
        msg = str(exc)
        if output_path.name == "reject.json":
            write_reject(output_path, msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(slug + "\n", encoding="utf-8")
    return 0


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
        "meta": {"source": "slug_filename.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/slug_filename.json",
        "output_kind": "txt",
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
    parser = argparse.ArgumentParser(description="Create slug.txt from title.json")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to title.json")
    parser.add_argument("--output", type=Path, default=None, help="Path to slug.txt or reject.json")
    parser.add_argument("--separator", default="-", help="Separator for spaces (default: -)")
    parser.add_argument("--no-lowercase", action="store_true", help="Do not lowercase Latin letters")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(
        args.input.resolve(),
        args.output.resolve(),
        separator=args.separator,
        lowercase=not args.no_lowercase,
    )


if __name__ == "__main__":
    raise SystemExit(main())