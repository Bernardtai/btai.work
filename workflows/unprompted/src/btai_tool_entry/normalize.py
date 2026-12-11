#!/usr/bin/env python3
"""Normalize a captured design-gate audit report into canonical result.json."""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

SCHEMA = "design_gate_audit/result/1"
REJECT_EXIT = 2

WORKFLOW_KEYS = ("workflow_id", "workflowId", "id", "workflow")
CHECKS_KEYS = ("checks", "gates", "results", "audit", "items")
CAPTURED_KEYS = ("captured_at", "capture", "timestamp", "created_at")
CHECK_ID_KEYS = ("id", "check_id", "name", "gate", "key", "check")
CHECK_STATUS_KEYS = ("status", "state", "result", "outcome")
CHECK_MSG_KEYS = ("message", "detail", "description", "reason", "notes")

def pick(obj: dict, keys: tuple[str, ...]):
    for key in keys:
        if key in obj:
            return key, obj[key]
    return None, None


def normalize_status(value):
    if not isinstance(value, str):
        return None
    v = value.strip().lower()
    mapping = {
        "pass": "pass",
        "passed": "pass",
        "ok": "pass",
        "success": "pass",
        "fail": "fail",
        "failed": "fail",
        "error": "fail",
        "failure": "fail",
        "warn": "warn",
        "warning": "warn",
        "warnings": "warn",
        "skip": "skip",
        "skipped": "skip",
        "ignored": "skip",
        "pending": "pending",
        "unknown": "unknown",
    }
    return mapping.get(v, v)


def mirror_input(input_path: Path, out_dir: Path, *, raw: str | None = None) -> None:
    """Echo the capture beside outputs (wrap invalid JSON so gate checks can parse it)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    dest = out_dir / input_path.name
    if dest.resolve() == input_path.resolve():
        return
    text = raw if raw is not None else input_path.read_text(encoding="utf-8")
    try:
        json.loads(text)
        dest.write_text(text, encoding="utf-8")
    except json.JSONDecodeError:
        payload = {"_unparsed_input": text}
        dest.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def resolve_input(path: Path) -> tuple[str, Path]:
    if path.is_dir():
        json_path = path / "design_gate_audit.json"
        if json_path.is_file():
            return json_path.read_text(encoding="utf-8"), json_path
        md_path = path / "audit_report.md"
        if md_path.is_file():
            text = md_path.read_text(encoding="utf-8")
            match = re.search(r"```json\s*(.*?)```", text, re.S | re.I)
            if not match:
                raise ValueError("no json fence found")
            return match.group(1).strip(), md_path
        raise FileNotFoundError("design_gate_audit.json or audit_report.md not found")
    if path.is_file():
        if path.suffix.lower() == ".json" or path.name == "design_gate_audit.json":
            return path.read_text(encoding="utf-8"), path
        if path.suffix.lower() in {".md", ".markdown"}:
            text = path.read_text(encoding="utf-8")
            match = re.search(r"```json\s*(.*?)```", text, re.S | re.I)
            if not match:
                raise ValueError("no json fence found")
            return match.group(1).strip(), path
    raise FileNotFoundError(f"cannot read input: {path}")


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    result_path = output_dir / "result.json"
    if result_path.is_file():
        result_path.unlink()
    payload = {"error": message, "ok": False}
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_dir / "reject.json", message)
    except ImportError:
        (output_dir / "reject.json").write_text(
            json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def write_result(output_dir: Path, payload: dict) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    if reject_path.is_file():
        reject_path.unlink()
    text = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    (output_dir / "result.json").write_text(text, encoding="utf-8")


def _track_alias(aliases: list[str], key: str | None, canonical: str) -> None:
    if key and key != canonical and key not in aliases:
        aliases.append(key)


def normalize_check(item, index: int, aliases: list[str]) -> dict:
    if isinstance(item, str):
        return {"id": item, "status": "unknown"}
    if not isinstance(item, dict):
        return {"id": f"check-{index}", "status": "unknown", "message": str(item)}
    st_key, status = pick(item, CHECK_STATUS_KEYS)
    id_key, cid = pick(item, CHECK_ID_KEYS)
    msg_key, message = pick(item, CHECK_MSG_KEYS)
    _track_alias(aliases, st_key, "status")
    _track_alias(aliases, id_key, "id")
    _track_alias(aliases, msg_key, "message")
    out = {
        "id": str(cid) if cid is not None else f"check-{index}",
        "status": normalize_status(status) or "unknown",
    }
    if message is not None:
        out["message"] = str(message)
    return out


def normalize_root(obj: dict) -> tuple[dict | None, str | None]:
    aliases: list[str] = []
    if not isinstance(obj, dict):
        return None, "invalid_input: root must be a JSON object"

    wf_key, workflow_id = pick(obj, WORKFLOW_KEYS)
    ck_key, checks = pick(obj, CHECKS_KEYS)
    _track_alias(aliases, wf_key, "workflow_id")
    _track_alias(aliases, ck_key, "checks")

    if workflow_id is None:
        return None, "invalid_input: missing workflow_id"
    if not isinstance(checks, list) or len(checks) == 0:
        return None, "invalid_input: checks must be a non-empty array"

    _cap_key, captured_at = pick(obj, CAPTURED_KEYS)

    normalized_checks = [normalize_check(item, i, aliases) for i, item in enumerate(checks)]
    statuses = [check["status"] for check in normalized_checks]
    if all(status == "pass" for status in statuses):
        overall_status = "pass"
    elif any(status == "fail" for status in statuses):
        overall_status = "fail"
    elif any(status == "warn" for status in statuses):
        overall_status = "warn"
    else:
        overall_status = "unknown"

    result = {
        "ok": True,
        "schema": SCHEMA,
        "workflow_id": str(workflow_id),
        "captured_at": captured_at if isinstance(captured_at, (str, int, float)) else None,
        "overall_status": overall_status,
        "checks": normalized_checks,
        "normalization": {
            "aliases_resolved": aliases,
            "notes": [],
        },
    }
    return result, None


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(allow_abbrev=False)
    parser.add_argument("--input", type=Path, default=None, help="Path to design_gate_audit.json or audit_report.md")
    parser.add_argument(
        "--input-dir",
        type=Path,
        default=None,
        help="Directory containing design_gate_audit.json or audit_report.md",
    )
    parser.add_argument("--output-dir", type=Path, required=True, help="Directory for result.json or reject.json")
    args = parser.parse_args(argv)

    if args.input is not None:
        input_path = args.input
    elif args.input_dir is not None:
        input_path = args.input_dir
    else:
        parser.error("one of --input or --input-dir is required")

    output_dir = args.output_dir
    source_name = "design_gate_audit.json"

    mirror_path = input_path if input_path.is_file() else input_path / "design_gate_audit.json"

    try:
        text, source_path = resolve_input(input_path)
        source_name = source_path.name
    except FileNotFoundError as exc:
        if mirror_path.is_file():
            mirror_input(mirror_path, output_dir)
        write_reject(output_dir, f"invalid input: {exc}")
        return REJECT_EXIT
    except (OSError, ValueError) as exc:
        if mirror_path.is_file():
            mirror_input(mirror_path, output_dir)
        write_reject(output_dir, f"invalid input: {exc}")
        return REJECT_EXIT

    if mirror_path.is_file():
        mirror_input(mirror_path, output_dir, raw=text if source_path == mirror_path else None)

    try:
        obj = json.loads(text)
    except json.JSONDecodeError:
        write_reject(output_dir, f"invalid input: {source_name} is not valid JSON")
        return REJECT_EXIT

    result, error = normalize_root(obj)
    if error:
        write_reject(output_dir, error)
        return REJECT_EXIT

    result["source_file"] = source_name
    write_result(output_dir, result)
    return 0


if __name__ == "__main__":
    sys.exit(main())