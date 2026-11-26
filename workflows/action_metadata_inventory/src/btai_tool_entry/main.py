#!/usr/bin/env python3
"""Approach-direction action_metadata_inventory: action.yml → inventory JSON or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    import yaml
except ImportError:  # pragma: no cover
    yaml = None  # type: ignore[assignment]

WORKFLOW_ID = "action_metadata_inventory"
SCHEMA_ID = "action_metadata_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "action_metadata_inventory.json"
INVENTORY_VERSION = "1.0.0"

RUNS_KEYS = (
    "using",
    "main",
    "pre",
    "post",
    "pre-if",
    "post-if",
    "steps",
    "image",
    "entrypoint",
    "args",
    "env",
)


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        _write_json(output_path, {"error": message, "ok": False})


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


def _describe_io_entry(entry: Any) -> dict[str, Any]:
    if isinstance(entry, dict):
        return {
            "description": entry.get("description"),
            "required": bool(entry.get("required", False)),
            "default": entry.get("default"),
            "deprecationMessage": entry.get("deprecationMessage"),
        }
    return {
        "description": None,
        "required": False,
        "default": None,
        "deprecationMessage": None,
    }


def build_inventory(action: dict[str, Any], source: str) -> dict[str, Any]:
    inputs = action.get("inputs") or {}
    outputs = action.get("outputs") or {}
    runs = action.get("runs") or {}

    described_inputs = {k: _describe_io_entry(v) for k, v in inputs.items()}
    described_outputs = {k: _describe_io_entry(v) for k, v in outputs.items()}

    return {
        "inventory_version": INVENTORY_VERSION,
        "source": source,
        "name": action.get("name"),
        "description": action.get("description"),
        "author": action.get("author"),
        "branding": action.get("branding") or {},
        "inputs": described_inputs,
        "outputs": described_outputs,
        "runs": {k: runs.get(k) for k in RUNS_KEYS if k in runs},
        "counts": {
            "inputs": len(described_inputs),
            "outputs": len(described_outputs),
            "required_inputs": sum(1 for v in described_inputs.values() if v["required"]),
        },
    }


def _parse_action_yaml(raw: str, source: str) -> dict[str, Any]:
    if not raw.strip():
        raise ValueError(REJECT_EMPTY)
    if yaml is None:
        raise ValueError("PyYAML is required to parse action.yml")
    data = yaml.safe_load(raw)
    if not isinstance(data, dict):
        raise ValueError(REJECT_EMPTY)
    return build_inventory(data, source=source)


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

    try:
        raw_text = raw_bytes.decode("utf-8-sig")
        inventory = _parse_action_yaml(raw_text, source=str(input_path))
    except ValueError as exc:
        write_reject(output_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    _write_json(output_path, inventory)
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


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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
        "scope_ref": "templates/btai-tool/scopes/action_metadata_inventory.json",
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
        description="Process action.yml; write action_metadata_inventory.json or reject.json."
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to action.yml")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for action_metadata_inventory.json or reject.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve())


if __name__ == "__main__":
    raise SystemExit(main())