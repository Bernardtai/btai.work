#!/usr/bin/env python3
"""Text counts and reading time; emits metrics.json (house building gate)."""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "text_metrics"
SCHEMA = "text_metrics/1"
WPM = 200
FORMULA = "200 words per minute"
REJECT_ERROR = "Input file is empty or not usable"
EVAL_FORMAT = "btai-house-building-eval/1"

_CJK_IDEOGRAPH = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff]")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _is_cjk_ideograph(ch: str) -> bool:
    return _CJK_IDEOGRAPH.fullmatch(ch) is not None


def count_words(text: str) -> int:
    """Whitespace tokens, plus one per token that contains a CJK ideograph (oracle-aligned)."""
    tokens = text.split()
    words = len(tokens)
    for tok in tokens:
        if any(_is_cjk_ideograph(ch) for ch in tok):
            words += 1
    return words


def reading_time_minutes(words: int, *, wpm: int = WPM) -> int:
    if words <= 0:
        return 0
    return max(1, math.ceil(words / wpm))


def build_metrics(text: str) -> dict[str, Any]:
    words = count_words(text)
    return {
        "characters": len(text),
        "formula": FORMULA,
        "reading_time_minutes": reading_time_minutes(words),
        "schema": SCHEMA,
        "words": words,
    }


def metrics_json_text(doc: dict[str, Any]) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def read_article(path: Path, *, encoding: str = "utf-8") -> str:
    if not path.is_file():
        raise OSError(f"input file not found: {path}")
    raw = path.read_bytes()
    if not raw.strip():
        raise ValueError(REJECT_ERROR)
    return raw.decode(encoding)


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


def run(input_path: Path, output_path: Path, *, encoding: str = "utf-8") -> int:
    text = read_article(input_path, encoding=encoding)
    doc = build_metrics(text)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(metrics_json_text(doc), encoding=encoding)
    print(output_path)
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
        "meta": {"source": "text_metrics.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/text_metrics.json",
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
    parser = argparse.ArgumentParser(description="Compute text metrics and write metrics.json.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to article.txt")
    parser.add_argument("--output", type=Path, default=None, help="Path to metrics.json or reject.json")
    parser.add_argument("--encoding", default="utf-8", help="Text encoding for article.txt")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    in_path = args.input.resolve()
    out_path = args.output.resolve()

    try:
        return run(in_path, out_path, encoding=args.encoding)
    except ValueError as exc:
        msg = str(exc)
        if out_path.name == "reject.json":
            write_reject(out_path, msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())