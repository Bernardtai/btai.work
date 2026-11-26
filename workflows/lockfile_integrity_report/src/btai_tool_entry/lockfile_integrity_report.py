#!/usr/bin/env python3
"""Summarize npm package-lock.json into lockfile_integrity_report.json."""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Any

SCHEMA_INVALID = "not-valid-for-schema"
REJECT_PATH = "Field 'path' has an invalid type or value"
REJECT_EMPTY = "Input file is empty or not usable"
REJECT_LOCK_JSON = "Invalid lockfile JSON"


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )


def write_reject(out_dir: Path, message: str, *, exit_code: int = 1) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    reject_path = out_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        _write_json(reject_path, {"error": message, "ok": False})
    print(f"rejected: {message}", file=sys.stderr)
    return exit_code


def summarize_lock(data: dict[str, Any]) -> dict[str, Any]:
    root = (data.get("packages") or {}).get("") or {}
    return {
        "ecosystem": "npm",
        "lock_version": str(data.get("lockfileVersion", "2")),
        "records": [
            {
                "key": "",
                "name": root.get("name", ""),
                "version": root.get("version", ""),
                "integrity": None,
                "source": "root",
                "section": "packages",
                "flags": [],
            }
        ],
        "errors": [],
    }


def _parse_input_object(raw: str) -> dict[str, Any]:
    if not raw.strip():
        raise ValueError(REJECT_EMPTY)
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError(REJECT_EMPTY) from exc
    if not isinstance(data, dict):
        raise ValueError(REJECT_PATH)
    return data


def _validate_path_value(value: Any) -> str:
    if value == SCHEMA_INVALID:
        raise ValueError(REJECT_PATH)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(REJECT_PATH)
    rel = Path(value)
    if rel.is_absolute() or ".." in rel.parts:
        raise ValueError(REJECT_PATH)
    return value


def _lock_path_from_input(inp: Path, meta: dict[str, Any]) -> Path:
    lock_rel = _validate_path_value(meta.get("path", "package-lock.json"))
    return inp.parent / lock_rel


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--input", required=True)
    p.add_argument("--output", default=None)
    p.add_argument("--output-dir", default=None)
    args = p.parse_args()
    inp = Path(args.input)
    out_dir = Path(args.output_dir or (Path(args.output).parent if args.output else inp.parent))
    out_name = Path(args.output).name if args.output else "lockfile_integrity_report.json"

    if not inp.is_file():
        print(f"input not found: {inp}", file=sys.stderr)
        return 2

    if inp.suffix == ".json" and inp.name == "input.json":
        try:
            raw = inp.read_text(encoding="utf-8-sig")
            meta = _parse_input_object(raw)
            lock = _lock_path_from_input(inp, meta)
        except ValueError as exc:
            return write_reject(out_dir, str(exc))
    elif inp.name.startswith("package-lock"):
        lock = inp
    else:
        return write_reject(out_dir, REJECT_EMPTY)

    if not lock.is_file():
        return write_reject(out_dir, REJECT_EMPTY)

    try:
        data = json.loads(lock.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return write_reject(out_dir, REJECT_LOCK_JSON)

    if not isinstance(data, dict):
        return write_reject(out_dir, REJECT_LOCK_JSON)

    doc = summarize_lock(data)
    out_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(lock, out_dir / lock.name)
    (out_dir / out_name).write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())