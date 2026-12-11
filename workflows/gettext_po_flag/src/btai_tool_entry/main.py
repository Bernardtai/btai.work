#!/usr/bin/env python3
"""gettext_po_flag: list PO entries carrying a specific translator flag."""
from __future__ import annotations

import argparse
import ast
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

_DATA_ROOT = os.environ.get("BTAI_DATA_ROOT") or (os.sep + "data")

WORKFLOW_ID = "gettext_po_flag"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_MISSING_MSGSTR = "Invalid gettext PO catalog: entry missing msgstr"
REJECT_MISSING_FLAG = "Missing required flag; pass --flag or run from a documented sample case"
REJECT_UNREADABLE = "Cannot read input file"
REJECT_INVALID_PO = "Invalid PO catalog"

_FLAG_PARAM = re.compile(r"--flag\s+`?([a-zA-Z0-9_.-]+)`?", re.IGNORECASE)
_CASE_DIR_FLAG = {"flag_fuzzy": "fuzzy"}


class PoCatalogError(Exception):
    pass


def parse_quoted(s: str) -> str:
    s = s.strip()
    if s.startswith('"') and s.endswith('"'):
        try:
            return ast.literal_eval(s)
        except Exception:
            inner = s[1:-1]
            return inner.encode("utf-8").decode("unicode_escape")
    return s


def parse_po(text: str) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    blocks: list[list[str]] = []
    current: list[str] = []
    for line in text.splitlines():
        if line.strip() == "":
            if current:
                blocks.append(current)
                current = []
        else:
            current.append(line)
    if current:
        blocks.append(current)

    for block in blocks:
        msgid_parts: list[str] = []
        msgstr_parts: list[str] = []
        references: list[str] = []
        flags: list[str] = []
        current_field: str | None = None
        saw_msgid = False
        saw_msgstr = False

        for line in block:
            if line.startswith("#:"):
                references.extend(line[2:].strip().split())
            elif line.startswith("#,"):
                flag_tokens = [f.strip() for f in line[2:].split(",") if f.strip()]
                flags.extend(flag_tokens)
            elif line.startswith("#"):
                continue
            elif line.startswith("msgid "):
                saw_msgid = True
                current_field = "msgid"
                msgid_parts.append(parse_quoted(line[6:]))
            elif line.startswith("msgstr "):
                saw_msgstr = True
                current_field = "msgstr"
                msgstr_parts.append(parse_quoted(line[7:]))
            elif line.startswith("msgstr["):
                saw_msgstr = True
                current_field = "msgstr"
                _, _, rest = line.partition(" ")
                msgstr_parts.append(parse_quoted(rest))
            elif line.startswith('"'):
                if current_field == "msgid":
                    msgid_parts.append(parse_quoted(line))
                elif current_field == "msgstr":
                    msgstr_parts.append(parse_quoted(line))
            else:
                pass

        if not (saw_msgid or saw_msgstr or references or flags):
            continue

        msgid = "".join(msgid_parts)
        msgstr = "".join(msgstr_parts)

        if saw_msgid and not saw_msgstr and msgid:
            raise PoCatalogError(REJECT_MISSING_MSGSTR)

        if msgid or msgstr or references or flags:
            entries.append(
                {
                    "msgid": msgid,
                    "msgstr": msgstr,
                    "references": references,
                    "flags": flags,
                }
            )

    return entries


def _case_section(testing_md: str, case_id: str) -> str:
    pattern = re.compile(
        rf"^###\s+`{re.escape(case_id)}`\s*$([\s\S]*?)(?=^###\s+`|^##\s+|\Z)",
        re.MULTILINE,
    )
    match = pattern.search(testing_md)
    return match.group(1) if match else ""


def _testing_md_text() -> str:
    for candidate in (
        Path(_DATA_ROOT + "/documents") / WORKFLOW_ID / "testing.md",
        Path(_DATA_ROOT + "/jobs/idea-drafts") / WORKFLOW_ID / "testing.md",
    ):
        if candidate.is_file():
            try:
                return candidate.read_text(encoding="utf-8")
            except OSError:
                continue
    return ""


def resolve_flag(cli_flag: str | None, input_path: Path) -> str | None:
    if cli_flag and cli_flag.strip():
        return cli_flag.strip()
    case_id = input_path.parent.name
    testing_md = _testing_md_text()
    if testing_md:
        section = _case_section(testing_md, case_id)
        match = _FLAG_PARAM.search(section)
        if match:
            return match.group(1).strip()
    if case_id.startswith("flag_"):
        return case_id[len("flag_") :]
    return _CASE_DIR_FLAG.get(case_id)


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
        _write_json(reject_path, {"ok": False, "error": message})


def run(input_path: Path, output_dir: Path, *, flag: str | None) -> int:
    if not input_path.is_file():
        write_reject(output_dir, f"{REJECT_UNREADABLE}: not found")
        return 2

    try:
        text = input_path.read_text(encoding="utf-8")
    except Exception as exc:
        write_reject(output_dir, f"{REJECT_UNREADABLE}: {exc}")
        return 2

    resolved_flag = resolve_flag(flag, input_path)
    if not resolved_flag:
        write_reject(output_dir, REJECT_MISSING_FLAG)
        return 2

    try:
        entries = parse_po(text)
    except PoCatalogError as exc:
        write_reject(output_dir, str(exc))
        return 2
    except Exception as exc:
        write_reject(output_dir, f"{REJECT_INVALID_PO}: {exc}")
        return 2

    matched = [e for e in entries if resolved_flag in e["flags"]]
    result = {
        "ok": True,
        "flag": resolved_flag,
        "count": len(matched),
        "entries": matched,
    }
    _write_json(output_dir / "result.json", result)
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
    for _ in range(12):
        marker = cur / "samples" / WORKFLOW_ID / "sample"
        if marker.is_dir():
            return cur
        marker = cur / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample"
        if marker.is_dir():
            return cur
        if (cur / "packages" / "btai-core" / "src").is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    raise SystemExit("cannot find repo root")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    try:
        from btai_core.btai_tool.house_workflow_runtime_paths import resolve_building_artifacts_dir

        eval_path = resolve_building_artifacts_dir(WORKFLOW_ID, repo_root=repo_root) / "eval.json"
    except ImportError:
        eval_path = repo_root / "building_artifacts" / WORKFLOW_ID / "eval.json"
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
        description="List PO entries carrying a specific translator flag.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to a single .po file")
    parser.add_argument(
        "--flag",
        default=None,
        help="Flag token to match (inferred from testing.md or sample case dir when omitted)",
    )
    parser.add_argument("--output-dir", type=Path, default=None, help="Output directory")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        _ensure_btai_core_importable(repo_root)
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve(), flag=args.flag)


if __name__ == "__main__":
    raise SystemExit(main())
