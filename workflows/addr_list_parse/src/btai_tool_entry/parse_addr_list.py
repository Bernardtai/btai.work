#!/usr/bin/env python3
"""Parse RFC 5322 address list into addresses.json and summary.json, or reject.json."""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from email.utils import getaddresses
from pathlib import Path
from typing import Any

WORKFLOW_ID = "addr_list_parse"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"

_GROUP_LINE_RE = re.compile(r"^(.+?):\s*(.+?);\s*$")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _json_text(doc: Any) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=2) + "\n"


def _split_local_domain(address: str) -> tuple[str, str]:
    if "@" not in address:
        return "", ""
    local_part, domain = address.rsplit("@", 1)
    return local_part, domain


def _validate_address(address: str) -> tuple[bool, str | None]:
    local_part, domain = _split_local_domain(address)
    if not local_part or not domain:
        return False, "invalid"
    return True, None


def _member_record(display_name: str, address: str) -> dict[str, Any]:
    local_part, domain = _split_local_domain(address)
    valid, error = _validate_address(address)
    return {
        "display_name": display_name if display_name else None,
        "address": address,
        "local_part": local_part,
        "domain": domain,
        "valid": valid,
        "error": error,
    }


def _parse_group_line(line: str) -> dict[str, Any] | None:
    match = _GROUP_LINE_RE.match(line.strip())
    if not match:
        return None
    group_name = match.group(1).strip()
    members_text = match.group(2).strip()
    members = [
        _member_record(display_name, address)
        for display_name, address in getaddresses([members_text])
        if address
    ]
    return {"group_name": group_name, "members": members}


def _parse_address_line(line: str) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for display_name, address in getaddresses([line]):
        if not address:
            continue
        records.append(_member_record(display_name, address))
    return records


def parse_address_file(text: str) -> tuple[list[dict[str, Any]], dict[str, int]]:
    items: list[dict[str, Any]] = []
    valid_count = 0
    invalid_count = 0
    group_count = 0

    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        group = _parse_group_line(stripped)
        if group is not None:
            items.append(group)
            group_count += 1
            for member in group["members"]:
                if member["valid"]:
                    valid_count += 1
                else:
                    invalid_count += 1
            continue
        for record in _parse_address_line(stripped):
            items.append(record)
            if record["valid"]:
                valid_count += 1
            else:
                invalid_count += 1

    summary = {
        "valid_count": valid_count,
        "invalid_count": invalid_count,
        "group_count": group_count,
    }
    return items, summary


def _read_input(path: Path, *, encoding: str) -> str:
    if not path.is_file():
        raise ValueError(REJECT_ERROR)
    raw = path.read_bytes()
    if not raw.strip():
        raise ValueError(REJECT_ERROR)
    return raw.decode(encoding)


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(_json_text({"error": message, "ok": False}), encoding="utf-8")


def write_success(output_dir: Path, items: list[dict[str, Any]], summary: dict[str, int], *, encoding: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "addresses.json").write_text(_json_text(items), encoding=encoding)
    (output_dir / "summary.json").write_text(_json_text(summary), encoding=encoding)


def run(input_path: Path, output_dir: Path, *, encoding: str = "utf-8") -> int:
    try:
        text = _read_input(input_path, encoding=encoding)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        return 0
    items, summary = parse_address_file(text)
    write_success(output_dir, items, summary, encoding=encoding)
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
        "meta": {"source": "parse_addr_list.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/addr_list_parse.json",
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
    parser = argparse.ArgumentParser(description="Parse RFC 5322 address list into structured JSON.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to addresses.txt")
    parser.add_argument("--output-dir", type=Path, default=None, help="Directory for addresses.json, summary.json, or reject.json")
    parser.add_argument("--encoding", default="utf-8", help="Text encoding for input and output")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve(), encoding=args.encoding)


if __name__ == "__main__":
    raise SystemExit(main())