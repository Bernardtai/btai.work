#!/usr/bin/env python3
"""Fill team Markdown templates from fields JSON (house building gate + --sample-build)."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "team_template_fill"
EVAL_FORMAT = "btai-house-building-eval/1"

VALID_TEMPLATE_IDS = frozenset({"pr", "adr", "issue", "release"})

REQUIRED: dict[str, tuple[str, ...]] = {
    "release": ("version", "date", "summary"),
    "pr": ("title", "summary", "changes"),
    "adr": ("title", "status", "context", "decision", "consequences"),
    "issue": ("title", "description", "expected"),
}


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def load_fields(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, dict):
        raise ValueError("fields JSON must be an object")
    return data


def _missing_required(template_id: str, fields: dict[str, Any]) -> list[str]:
    need = REQUIRED.get(template_id, ())
    missing: list[str] = []
    for key in need:
        val = fields.get(key)
        if val is None or (isinstance(val, str) and not val.strip()):
            missing.append(key)
    return missing


def render_release(fields: dict[str, Any]) -> str:
    lines = [
        f"# Release {fields['version']} ({fields['date']})",
        "",
        "## Summary",
        "",
        str(fields["summary"]),
        "",
        "<!-- template_id=release -->",
    ]
    return "\n".join(lines)


def render_pr(fields: dict[str, Any]) -> str:
    lines = [
        f"# PR: {fields['title']}",
        "",
        "## Summary",
        "",
        str(fields["summary"]),
        "",
        "## Changes",
        "",
        str(fields["changes"]),
    ]
    if fields.get("testing") not in (None, ""):
        lines.extend(["", "## Testing", "", str(fields["testing"])])
    lines.extend(["", "<!-- template_id=pr -->"])
    return "\n".join(lines)


def render_adr(fields: dict[str, Any]) -> str:
    lines = [
        f"# ADR: {fields['title']}",
        "",
        "## Status",
        "",
        str(fields["status"]),
        "",
        "## Context",
        "",
        str(fields["context"]),
        "",
        "## Decision",
        "",
        str(fields["decision"]),
        "",
        "## Consequences",
        "",
        str(fields["consequences"]),
        "",
        "<!-- template_id=adr -->",
    ]
    return "\n".join(lines)


def render_issue(fields: dict[str, Any]) -> str:
    lines = [
        f"# Issue: {fields['title']}",
        "",
        "## Description",
        "",
        str(fields["description"]),
        "",
        "## Expected",
        "",
        str(fields["expected"]),
    ]
    if fields.get("steps_to_reproduce") not in (None, ""):
        lines.extend(
            [
                "",
                "## Steps to Reproduce",
                "",
                str(fields["steps_to_reproduce"]),
            ]
        )
    lines.extend(["", "<!-- template_id=issue -->"])
    return "\n".join(lines)


RENDERERS = {
    "release": render_release,
    "pr": render_pr,
    "adr": render_adr,
    "issue": render_issue,
}


def write_reject(output_path: Path, message: str) -> None:
    doc = {"ok": False, "error": message}
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")


def run(input_path: Path, output_path: Path) -> None:
    fields = load_fields(input_path)
    template_id = fields.get("template_id")
    if not template_id or not str(template_id).strip():
        raise ValueError("missing required field: template_id")
    template_id = str(template_id).strip()
    if template_id not in VALID_TEMPLATE_IDS:
        raise ValueError(f"unsupported template_id: {template_id}")

    missing = _missing_required(template_id, fields)
    if missing:
        raise ValueError(f"missing required field: {missing[0]}")

    body = RENDERERS[template_id](fields)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(body, encoding="utf-8")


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
        "meta": {"source": "team_template_fill.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/team_template_fill.json",
        "output_kind": "md",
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
    parser = argparse.ArgumentParser(description="Fill team Markdown templates from fields JSON.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to fields.json")
    parser.add_argument("--output", type=Path, default=None, help="Path to filled.md or reject.json")
    parser.add_argument(
        "--fields",
        type=Path,
        default=None,
        help="Alias for --input (manual runs)",
    )
    parser.add_argument("--out", type=Path, default=None, help="Alias for --output (manual runs)")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    input_path = args.input or args.fields
    output_path = args.output or args.out
    if input_path is None or output_path is None:
        parser.error("--input and --output are required unless --sample-build")

    try:
        run(input_path.resolve(), output_path.resolve())
        return 0
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        if output_path.name == "reject.json" or (
            output_path.suffix == ".json" and output_path.name != "filled.md"
        ):
            write_reject(output_path.resolve(), str(exc))
            print(f"rejected: {exc}", file=sys.stderr)
            return 0
        print(f"error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())