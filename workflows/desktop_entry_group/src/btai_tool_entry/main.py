#!/usr/bin/env python3
"""Read a .desktop file; write result.json or reject.json for the selected group."""
from __future__ import annotations

import argparse
import configparser
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "desktop_entry_group"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"


class DesktopEntryGroupError(Exception):
    pass


def parse_desktop(path: Path, encoding: str) -> configparser.ConfigParser:
    parser = configparser.ConfigParser(
        interpolation=None,
        strict=False,
        delimiters=("=", ":"),
        comment_prefixes=("#", ";"),
        inline_comment_prefixes=("#", ";"),
    )
    parser.optionxform = str
    with path.open("r", encoding=encoding) as handle:
        parser.read_file(handle)
    return parser


def select_group(parser: configparser.ConfigParser, group: str) -> dict[str, Any]:
    if group == "entry":
        section = "Desktop Entry"
        if not parser.has_section(section):
            raise DesktopEntryGroupError("missing_section:Desktop Entry")
        return {
            "group": "entry",
            "section": section,
            "keys": {key: parser.get(section, key, raw=True) for key in parser.options(section)},
        }
    if group == "action":
        actions = []
        for section in parser.sections():
            if section.startswith("Desktop Action "):
                actions.append(
                    {
                        "section": section,
                        "keys": {key: parser.get(section, key, raw=True) for key in parser.options(section)},
                    }
                )
        return {"group": "action", "actions": actions}
    raise DesktopEntryGroupError("invalid_group")


def build_result(input_path: Path, group: str, parser: configparser.ConfigParser) -> dict[str, Any]:
    selected = select_group(parser, group)
    result: dict[str, Any] = {
        "source": str(input_path.resolve()),
        "group": selected["group"],
    }
    if group == "entry":
        result["section"] = selected["section"]
        result["keys"] = selected["keys"]
    else:
        result["actions"] = selected["actions"]
    return result


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        _write_json(output_path, {"error": message, "ok": False})


def _input_unusable(raw: bytes) -> bool:
    if not raw.strip():
        return True
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return True
    return not text.strip()


def run(input_path: Path, output_path: Path, *, group: str, encoding: str) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    if _input_unusable(raw_bytes):
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    try:
        parser = parse_desktop(input_path, encoding)
        if group not in ("entry", "action"):
            write_reject(output_path, "invalid_group")
            print("rejected: invalid_group", file=sys.stderr)
            return 0
        result = build_result(input_path, group, parser)
    except DesktopEntryGroupError as exc:
        write_reject(output_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0
    except (configparser.Error, OSError, UnicodeDecodeError):
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    _write_json(output_path, result)
    return 0


def _ensure_btai_core_importable(repo_root: Path) -> None:
    core_src = repo_root / "packages" / "btai-core" / "src"
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src))


def _find_repo_root(start: Path) -> Path:
    if os.environ.get("BTAI_DATA_ROOT", "").strip():
        override = os.environ.get("BTAI_REPO_ROOT", "").strip()
        if override:
            return Path(override).expanduser().resolve()
    cur = start.resolve()
    for _ in range(10):
        marker = cur / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample"
        if marker.is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    raise SystemExit("cannot find repo root")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    from btai_core.btai_tool.house_workflow_runtime_paths import resolve_building_artifacts_dir

    eval_path = resolve_building_artifacts_dir(WORKFLOW_ID, repo_root=repo_root) / "eval.json"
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
        description="Extract Desktop Entry or Desktop Action group from a .desktop file.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to .desktop input file")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for result.json or reject.json",
    )
    parser.add_argument(
        "--group",
        choices=("entry", "action"),
        default="entry",
        help="Group to extract (default: entry)",
    )
    parser.add_argument("--encoding", default="utf-8", help="Input file encoding (default: utf-8)")
    args = parser.parse_args(argv)

    if args.sample_build:
        seed = args.repo_root or Path(os.environ.get("BTAI_REPO_ROOT", ""))
        if seed and str(seed).strip():
            _ensure_btai_core_importable(seed.resolve())
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        _ensure_btai_core_importable(repo_root)
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve(), group=args.group, encoding=args.encoding)


if __name__ == "__main__":
    raise SystemExit(main())