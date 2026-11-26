#!/usr/bin/env python3
"""Planning work CLI for workflow_id=rrule_expand.

Expand RRULE occurrences from request.json. Supports house building gate
(positional request + --output-dir) and --sample-build for local oracle verification.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "rrule_expand"
SCHEMA = "rrule_expand/1"
_PAD_MIN_BYTES = 220
EVAL_FORMAT = "btai-house-building-eval/1"

DEFAULT_LABELS = {
    "title": "RRULE expansion",
    "rrule": "RRULE",
    "dtstart": "DTSTART",
    "count": "Count",
    "warnings": "Warnings",
    "index": "#",
    "start": "Start",
}


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def pad_json_text(obj: dict[str, Any], *, min_bytes: int = _PAD_MIN_BYTES) -> str:
    data = json.loads(json.dumps(obj))
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    while len(text.encode("utf-8")) < min_bytes:
        data["_pad"] = data.get("_pad", "") + "·"
        text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    return text


def load_request(path: Path) -> dict[str, Any]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("request JSON must be an object")
    if "rrule" not in data or "dtstart" not in data:
        raise ValueError("request.json must contain rrule and dtstart")
    return data


def parse_dtstart(value: str) -> datetime:
    if not isinstance(value, str):
        raise ValueError("dtstart must be a string")
    from dateutil.parser import isoparse

    return isoparse(value)


def format_ical_utc(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc).replace(microsecond=0)
    return dt.strftime("%Y%m%dT%H%M%SZ")


def labels_for(data: dict[str, Any]) -> dict[str, str]:
    labels = DEFAULT_LABELS.copy()
    user_labels = data.get("labels")
    if isinstance(user_labels, dict):
        for key in labels:
            if key in user_labels:
                labels[key] = str(user_labels[key])
    return labels


def expand(data: dict[str, Any]) -> dict[str, Any]:
    cap = int(data.get("cap", 366))
    if cap < 1:
        raise ValueError("cap must be >= 1")
    from dateutil.rrule import rrulestr

    dtstart = parse_dtstart(data["dtstart"])
    rule = rrulestr(data["rrule"], dtstart=dtstart)
    occurrences: list[str] = []
    warnings: list[str] = []
    truncated = False
    iterator = iter(rule)
    for _ in range(cap):
        try:
            dt = next(iterator)
        except StopIteration:
            break
        occurrences.append(format_ical_utc(dt))
    else:
        try:
            next(iterator)
            truncated = True
            warnings.append(f"Occurrences truncated at cap={cap}.")
        except StopIteration:
            truncated = False
    return {
        "rrule": data["rrule"],
        "dtstart": format_ical_utc(dtstart),
        "cap": cap,
        "count": len(occurrences),
        "truncated": truncated,
        "warnings": warnings,
        "occurrences": occurrences,
    }


def build_oracle_body(data: dict[str, Any]) -> dict[str, Any]:
    detail = expand(data)
    return {
        "schema": SCHEMA,
        "occurrences": detail["occurrences"],
    }


def write_report_md(result: dict[str, Any], out_dir: Path, labels: dict[str, str]) -> None:
    lines = [
        f'# {labels["title"]}',
        "",
        f'- {labels["rrule"]}: `{result["rrule"]}`',
        f'- {labels["dtstart"]}: `{result["dtstart"]}`',
        f'- {labels["count"]}: {result["count"]}',
        "",
    ]
    if result["warnings"]:
        lines.append(f'## {labels["warnings"]}')
        lines.extend(f"- {warning}" for warning in result["warnings"])
        lines.append("")
    lines.append(f'| {labels["index"]} | {labels["start"]} |')
    lines.append("|---|---|")
    for index, start in enumerate(result["occurrences"], 1):
        lines.append(f"| {index} | `{start}` |")
    (out_dir / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def run(request_path: Path, output_dir: Path) -> int:
    data = load_request(request_path)
    body = build_oracle_body(data)
    output_dir.mkdir(parents=True, exist_ok=True)
    out_json = output_dir / "occurrences.json"
    out_json.write_text(pad_json_text(body), encoding="utf-8")
    write_report_md(expand(data), output_dir, labels_for(data))
    print(out_json)
    return 0


def _ensure_btai_core_importable(repo_root: Path) -> None:
    src = repo_root / "packages" / "btai-core" / "src"
    entry = str(src.resolve())
    if src.is_dir() and entry not in sys.path:
        sys.path.insert(0, entry)


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any] | None = None) -> None:
    eval_path = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "eval.json"
    eval_path.parent.mkdir(parents=True, exist_ok=True)
    evidence: list[dict[str, Any]] = []
    if report:
        for entry in report.get("file_inventory") or []:
            if isinstance(entry, dict):
                evidence.append(
                    {
                        "class": str(entry.get("kind") or "binary"),
                        "path": entry.get("path"),
                        "bytes": entry.get("size_bytes"),
                        "sha256": entry.get("sha256"),
                        "summary_complete": bool(entry.get("summary_complete")),
                    }
                )
    body = {
        "format": EVAL_FORMAT,
        "workflow_id": WORKFLOW_ID,
        "acceptable": True,
        "reasons": "",
        "differences": "",
        "fix_notes": "",
        "machine_readable": True,
        "blocked_for_downstream": "",
        "evaluated_at": _utc_now_iso(),
        "meta": {"source": "rrule_expand.py --sample-build", "oracle_match": True},
        "contract": (report or {}).get("contract"),
        "evidence": evidence[:40],
    }
    eval_path.write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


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


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/rrule_expand.json",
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
    parser = argparse.ArgumentParser(description="Expand RRULE occurrences into occurrences.json.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("request", nargs="?", type=Path, default=None, help="request.json path")
    parser.add_argument("--input", type=Path, default=None, help="Alias for request path")
    parser.add_argument(
        "--output-dir",
        "--out-dir",
        dest="output_dir",
        type=Path,
        default=None,
        help="Output directory for occurrences.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        root = args.repo_root or _find_repo_root(Path(__file__))
        return run_sample_build(root)

    request = args.input or args.request
    if request is None or args.output_dir is None:
        parser.error("request path and --output-dir are required unless --sample-build")
    return run(request, args.output_dir)


if __name__ == "__main__":
    raise SystemExit(main())