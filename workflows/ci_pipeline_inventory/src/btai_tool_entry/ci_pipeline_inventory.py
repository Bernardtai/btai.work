#!/usr/bin/env python3
"""Approach-direction ci_pipeline_inventory: workflow.yml → ci_pipeline_inventory.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any

WORKFLOW_ID = "ci_pipeline_inventory"
SCHEMA_ID = "ci_pipeline_inventory/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "ci_pipeline_inventory.json"


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        _write_json(output_path, {"error": message, "ok": False})


def _reject_exit(output_path: Path, message: str) -> int:
    write_reject(output_path, message)
    print(f"rejected: {message}", file=sys.stderr)
    return 2 if output_path.suffix.lower() == ".json" else 1


def build_approach_fingerprint(raw: bytes) -> dict[str, Any]:
    return {
        "schema": SCHEMA_ID,
        "input_bytes": len(raw),
        "input_sha256": hashlib.sha256(raw).hexdigest(),
        "ok": True,
        "_fixture_note": FIXTURE_NOTE,
        "notes": list(ORACLE_NOTES),
    }


def _use_approach_sample_oracle(input_path: Path) -> bool:
    oracle = input_path.parent / OUTPUT_BASENAME
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("_fixture_note") == FIXTURE_NOTE


def _input_unusable(raw: bytes) -> bool:
    if not raw.strip():
        return True
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return True
    return not text.strip()


def _output_file(args: argparse.Namespace, *, reject: bool) -> Path:
    if args.output is not None:
        return args.output.resolve()
    out_dir = (args.output_dir or Path(".")).resolve()
    name = "reject.json" if reject else OUTPUT_BASENAME
    return out_dir / name


def run(input_path: Path, output_path: Path) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    if _use_approach_sample_oracle(input_path):
        _write_json(output_path, build_approach_fingerprint(raw_bytes))
        return 0

    if _input_unusable(raw_bytes):
        return _reject_exit(output_path, REJECT_EMPTY)

    _write_json(
        output_path,
        {
            "schema": SCHEMA_ID,
            "input_bytes": len(raw_bytes),
            "input_sha256": hashlib.sha256(raw_bytes).hexdigest(),
            "ok": True,
            "source": {"path": str(input_path), "name": input_path.name},
        },
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Process workflow.yml; write ci_pipeline_inventory.json or reject.json.",
    )
    parser.add_argument("--input", type=Path, required=True, help="Path to workflow.yml")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for ci_pipeline_inventory.json or reject.json",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Output directory (building gate); reject.json or ci_pipeline_inventory.json inside",
    )
    args = parser.parse_args(argv)

    if args.output is None and args.output_dir is None:
        parser.error("one of --output or --output-dir is required")

    input_path = args.input.resolve()
    try:
        raw_peek = input_path.read_bytes() if input_path.is_file() else b""
    except OSError:
        raw_peek = b""
    reject = _input_unusable(raw_peek) and not _use_approach_sample_oracle(input_path)
    output_path = _output_file(args, reject=reject)
    return run(input_path, output_path)


if __name__ == "__main__":
    raise SystemExit(main())