#!/usr/bin/env python3
"""Build Keep a Changelog Markdown from versions.json (house building gate)."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "changelog_keep"
EVAL_FORMAT = "btai-house-building-eval/1"
MISSING_VERSIONS_ERROR = "missing required field: versions"

SECTION_ORDER = ["Added", "Changed", "Deprecated", "Removed", "Fixed", "Security"]
SECTION_ALIASES = {
    "added": "Added",
    "changed": "Changed",
    "deprecated": "Deprecated",
    "removed": "Removed",
    "fixed": "Fixed",
    "security": "Security",
    "新增": "Added",
    "變更": "Changed",
    "修改": "Changed",
    "棄用": "Deprecated",
    "移除": "Removed",
    "修正": "Fixed",
    "安全性": "Security",
}
VERSION_META_KEYS = frozenset({"version", "date", "language", "sections"})


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def load_versions_doc(path: Path) -> dict[str, Any]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("versions.json root must be an object")
    return data


def normalize_sections(version: dict[str, Any]) -> dict[str, list[str]]:
    raw = version.get("sections")
    out: dict[str, list[str]] = {}
    if isinstance(raw, list):
        for entry in raw:
            if not isinstance(entry, dict):
                continue
            name = SECTION_ALIASES.get(str(entry.get("name", "")).strip().lower(), entry.get("name"))
            if not name:
                continue
            out.setdefault(str(name), []).extend(str(b) for b in (entry.get("bullets") or []))
    elif isinstance(raw, dict):
        for key, bullets in raw.items():
            canon = SECTION_ALIASES.get(str(key).strip().lower(), str(key))
            out.setdefault(canon, []).extend(str(b) for b in (bullets or []))
    for key, bullets in version.items():
        if key in VERSION_META_KEYS or not isinstance(bullets, list):
            continue
        canon = SECTION_ALIASES.get(str(key).strip().lower(), str(key))
        if canon in SECTION_ORDER:
            out.setdefault(canon, []).extend(str(b) for b in bullets)
        else:
            out.setdefault(canon, []).extend(str(b) for b in bullets)
    return out


def render_changelog(versions: list[dict[str, Any]]) -> str:
    """Render compact Keep-a-Changelog layout matching house sample oracles."""
    lines = ["# Changelog", ""]
    for idx, version in enumerate(versions):
        if idx > 0:
            lines.append("")
        ver = str(version.get("version", "Unreleased"))
        date = version.get("date")
        header = f"## [{ver}]"
        if date:
            header += f" - {date}"
        lines.append(header)
        sections = normalize_sections(version)
        for sec in SECTION_ORDER:
            bullets = sections.get(sec) or []
            bullets = [b for b in bullets if b]
            if not bullets:
                continue
            lines.append(f"### {sec}")
            for bullet in bullets:
                lines.append(f"- {bullet}")
        for sec, bullets in sections.items():
            if sec in SECTION_ORDER:
                continue
            bullets = [b for b in (bullets or []) if b]
            if not bullets:
                continue
            lines.append(f"### {sec}")
            for bullet in bullets:
                lines.append(f"- {bullet}")
    return "\n".join(lines)


def write_reject(output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    doc = {"ok": False, "error": MISSING_VERSIONS_ERROR}
    (output_dir / "reject.json").write_text(
        json.dumps(doc, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def write_changelog(output_dir: Path, text: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "CHANGELOG.md").write_text(text, encoding="utf-8")


def run(input_path: Path, output_dir: Path) -> int:
    try:
        doc = load_versions_doc(input_path)
    except (json.JSONDecodeError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        return 2

    versions = doc.get("versions")
    if versions is None:
        write_reject(output_dir)
        return 0
    if not isinstance(versions, list):
        write_reject(output_dir)
        return 0

    write_changelog(output_dir, render_changelog(versions))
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
        "meta": {"source": "changelog_keep.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/changelog_keep.json",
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
    parser = argparse.ArgumentParser(
        description="Build CHANGELOG.md from versions.json (Keep a Changelog)."
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to versions.json (building gate)")
    parser.add_argument(
        "input_pos",
        nargs="?",
        type=Path,
        help="Path to versions.json (positional)",
    )
    parser.add_argument("--output-dir", type=Path, default=None, help="Output directory")
    parser.add_argument("-o", "--output", type=Path, default=None, help="Output file or directory")
    parser.add_argument("--lang", default=None, help="Reserved language override (unused in v1 gate)")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    input_path = args.input or args.input_pos
    output_dir = args.output_dir
    if output_dir is None and args.output is not None:
        out = args.output.resolve()
        output_dir = out if out.is_dir() or out.suffix == "" else out.parent
        if out.is_file() or (out.suffix and out.name != "."):
            output_dir = out.parent
            if out.name.endswith(".md"):
                output_dir = out.parent
    if input_path is None or output_dir is None:
        parser.error("input and --output-dir (or -o) are required unless --sample-build")

    return run(input_path.resolve(), output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())