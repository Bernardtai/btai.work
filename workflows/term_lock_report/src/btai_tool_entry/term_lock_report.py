#!/usr/bin/env python3
"""Glossary exact-match report against document text (house building gate)."""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "term_lock_report"
SCHEMA = "term_lock_report/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"
GLOSSARY_NAME = "glossary.json"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        _write_json(reject_path, {"error": message, "ok": False})


def read_doc(path: Path) -> str:
    if not path.is_file():
        raise OSError(f"input file not found: {path}")
    raw = path.read_text(encoding="utf-8-sig")
    if not raw.strip():
        raise ValueError(REJECT_ERROR)
    return raw


def resolve_glossary(doc_path: Path, explicit: Path | None) -> Path:
    if explicit is not None:
        return explicit.resolve()
    hit = doc_path.parent / GLOSSARY_NAME
    if hit.is_file():
        return hit.resolve()
    raise ValueError(f"no {GLOSSARY_NAME} found next to {doc_path.name}")


def glossary_terms(path: Path) -> list[str]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(raw, dict):
        return [str(k) for k in raw.keys()]
    if isinstance(raw, list):
        out: list[str] = []
        for item in raw:
            if isinstance(item, str):
                out.append(item)
            elif isinstance(item, dict):
                for key in ("term", "key", "name", "word"):
                    val = item.get(key)
                    if isinstance(val, str):
                        out.append(val)
                        break
        return out
    return []


def term_found_in_text(term: str, text: str) -> bool:
    return term in text


def build_term_report(terms: list[str], text: str) -> dict[str, Any]:
    found: list[str] = []
    missing: list[str] = []
    for term in terms:
        if term_found_in_text(term, text):
            found.append(term)
        else:
            missing.append(term)
    return {
        "found": found,
        "missing_in_text": missing,
        "schema": SCHEMA,
        "unexpected_variants": [],
    }


def mirror_glossary(glossary_path: Path, output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    target = output_dir / glossary_path.name
    if not target.is_file() or target.read_bytes() != glossary_path.read_bytes():
        shutil.copy2(glossary_path, target)


def _reject_empty_or_unusable(output_dir: Path, message: str | None = None) -> int:
    msg = (message or "").strip() or REJECT_ERROR
    write_reject(output_dir, msg)
    print(f"rejected: {msg}", file=sys.stderr)
    return 2


def run(doc_path: Path, glossary_path: Path | None, output_dir: Path) -> int:
    if not doc_path.is_file():
        return _reject_empty_or_unusable(output_dir)

    try:
        text = read_doc(doc_path)
    except ValueError as exc:
        return _reject_empty_or_unusable(output_dir, str(exc))
    except OSError as exc:
        write_reject(output_dir, REJECT_ERROR)
        print(str(exc), file=sys.stderr)
        return 2

    try:
        glossary = resolve_glossary(doc_path, glossary_path)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    try:
        terms = glossary_terms(glossary)
    except (json.JSONDecodeError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        return 2

    output_dir.mkdir(parents=True, exist_ok=True)
    _write_json(output_dir / "term_report.json", build_term_report(terms, text))
    mirror_glossary(glossary, output_dir)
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
        "meta": {"source": "term_lock_report.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/term_lock_report.json",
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
    parser = argparse.ArgumentParser(description="Report exact glossary term hits in document text.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to doc.txt")
    parser.add_argument(
        "--glossary",
        type=Path,
        default=None,
        help="Path to glossary.json (default: glossary.json beside --input)",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for term_report.json, reject.json, and mirrored glossary.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.glossary, args.output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())