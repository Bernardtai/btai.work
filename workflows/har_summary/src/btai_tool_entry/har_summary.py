#!/usr/bin/env python3
"""HAR request counts and slowest-request list (house building gate)."""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "har_summary"
SCHEMA = "har_summary/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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


def _time_ms(value: Any) -> int | float:
    try:
        num = float(value)
    except (TypeError, ValueError):
        return 0
    if num == int(num):
        return int(num)
    return num


def load_entries(path: Path) -> list[dict[str, Any]]:
    if not path.is_file():
        raise ValueError(REJECT_ERROR)
    raw = path.read_text(encoding="utf-8-sig")
    if not raw.strip():
        raise ValueError(REJECT_ERROR)
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError(REJECT_ERROR) from exc
    if not isinstance(data, dict):
        raise ValueError(REJECT_ERROR)
    log = data.get("log")
    if not isinstance(log, dict):
        raise ValueError(REJECT_ERROR)
    entries = log.get("entries")
    if not isinstance(entries, list):
        raise ValueError(REJECT_ERROR)
    return [e for e in entries if isinstance(e, dict)]


def build_summary(entries: list[dict[str, Any]], top_n: int) -> dict[str, Any]:
    status_counts: Counter[str] = Counter()
    ranked: list[tuple[int | float, str]] = []
    for entry in entries:
        resp = entry.get("response") if isinstance(entry.get("response"), dict) else {}
        status = resp.get("status")
        status_counts[str(status if status is not None else "UNKNOWN")] += 1
        req = entry.get("request") if isinstance(entry.get("request"), dict) else {}
        url = str(req.get("url") or "")
        t = _time_ms(entry.get("time"))
        ranked.append((t, url))
    ranked.sort(key=lambda item: item[0], reverse=True)
    slowest = [{"url": url, "time_ms": t} for t, url in ranked[: max(0, top_n)]]
    return {
        "schema": SCHEMA,
        "entry_count": len(entries),
        "status_counts": dict(sorted(status_counts.items())),
        "slowest": slowest,
    }


def run(input_path: Path, output_dir: Path, *, top_n: int) -> int:
    entries = load_entries(input_path)
    output_dir.mkdir(parents=True, exist_ok=True)
    _write_json(output_dir / "har_summary.json", build_summary(entries, top_n))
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
        "meta": {"source": "har_summary.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/har_summary.json",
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
    parser = argparse.ArgumentParser(description="Summarize a HAR file: entry count, status counts, slowest requests.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("input", type=Path, nargs="?", default=None, help="Path to trace.har")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for har_summary.json or reject.json",
    )
    parser.add_argument("--top-n", type=int, default=1, help="Number of slowest requests to include")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("input path and --output-dir are required unless --sample-build")

    input_path = args.input.resolve()
    output_dir = args.output_dir.resolve()

    try:
        return run(input_path, output_dir, top_n=args.top_n)
    except ValueError as exc:
        msg = str(exc)
        if msg == REJECT_ERROR:
            write_reject(output_dir, REJECT_ERROR)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())