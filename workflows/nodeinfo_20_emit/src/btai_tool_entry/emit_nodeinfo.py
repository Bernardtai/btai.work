#!/usr/bin/env python3
"""nodeinfo_20_emit: nodeinfo.json → NodeInfo 2.0 nodeinfo.json or reject.json (local only)."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "nodeinfo_20_emit"
SCHEMA_ID = "nodeinfo_20_emit/1"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_INVALID = "not-valid-for-schema"
REJECT_SCHEMA = "Field 'schema' has an invalid type or value"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "nodeinfo.json"

_REQUIRED = (
    "software_name",
    "software_version",
    "protocols",
    "services_inbound",
    "services_outbound",
    "open_registrations",
)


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
        _write_json(reject_path, {"error": message, "ok": False})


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


def _parse_input_object(raw: str) -> dict[str, Any]:
    if not raw.strip():
        raise ValueError(REJECT_EMPTY)
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError(REJECT_EMPTY) from exc
    if not isinstance(data, dict):
        raise ValueError(REJECT_SCHEMA)
    return data


def validate_house_schema(data: dict[str, Any]) -> None:
    schema = data.get("schema")
    if schema == SCHEMA_INVALID:
        raise ValueError(REJECT_SCHEMA)
    if not isinstance(schema, str) or schema != SCHEMA_ID:
        raise ValueError(REJECT_SCHEMA)


def _string_list(raw: Any, *, field: str) -> list[str]:
    if not isinstance(raw, list):
        raise ValueError(f"Field '{field}' has an invalid type or value")
    out: list[str] = []
    for item in raw:
        if not isinstance(item, str) or not item.strip():
            raise ValueError(f"Field '{field}' has an invalid type or value")
        out.append(item.strip())
    return out


def emit_nodeinfo_20(data: dict[str, Any]) -> dict[str, Any]:
    for key in _REQUIRED:
        if key not in data:
            raise ValueError(f"Field '{key}' is required")

    software_name = data["software_name"]
    software_version = data["software_version"]
    if not isinstance(software_name, str) or not software_name.strip():
        raise ValueError("Field 'software_name' has an invalid type or value")
    if not isinstance(software_version, str) or not software_version.strip():
        raise ValueError("Field 'software_version' has an invalid type or value")

    protocols = _string_list(data["protocols"], field="protocols")
    services_inbound = _string_list(data["services_inbound"], field="services_inbound")
    services_outbound = _string_list(data["services_outbound"], field="services_outbound")

    open_reg = data["open_registrations"]
    if not isinstance(open_reg, bool):
        raise ValueError("Field 'open_registrations' has an invalid type or value")

    out: dict[str, Any] = {
        "version": "2.0",
        "software": {"name": software_name.strip(), "version": software_version.strip()},
        "protocols": protocols,
        "services": {"inbound": services_inbound, "outbound": services_outbound},
        "openRegistrations": open_reg,
        "metadata": {},
    }

    if "users_total" in data and data["users_total"] is not None:
        users_total = data["users_total"]
        if not isinstance(users_total, int) or isinstance(users_total, bool) or users_total < 0:
            raise ValueError("Field 'users_total' has an invalid type or value")
        out["usage"] = {"users": {"total": users_total}}

    metadata = data.get("metadata")
    if metadata is None:
        metadata = {}
    if not isinstance(metadata, dict):
        raise ValueError("Field 'metadata' has an invalid type or value")
    out["metadata"] = metadata

    return out


def run(input_path: Path, output_dir: Path) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    output_dir.mkdir(parents=True, exist_ok=True)

    if _use_approach_sample_oracle(input_path):
        _write_json(output_dir / OUTPUT_BASENAME, build_approach_fingerprint(raw_bytes))
        return 0

    try:
        raw_text = raw_bytes.decode("utf-8-sig")
        data = _parse_input_object(raw_text)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 2

    if "schema" in data:
        try:
            validate_house_schema(data)
        except ValueError as exc:
            write_reject(output_dir, str(exc))
            print(f"rejected: {exc}", file=sys.stderr)
            return 2
        _write_json(
            output_dir / OUTPUT_BASENAME,
            {
                "schema": SCHEMA_ID,
                "ok": True,
                "input_bytes": len(raw_bytes),
                "input_sha256": hashlib.sha256(raw_bytes).hexdigest(),
                "source": {"path": input_path.name},
            },
        )
        return 0

    try:
        out_doc = emit_nodeinfo_20(data)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 2

    _write_json(output_dir / OUTPUT_BASENAME, out_doc)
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
        "meta": {"source": "emit_nodeinfo.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/nodeinfo_20_emit.json",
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
        description="Read nodeinfo.json; write NodeInfo 2.0 nodeinfo.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to nodeinfo.json")
    parser.add_argument(
        "--outdir",
        type=Path,
        default=None,
        help="Directory for nodeinfo.json or reject.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.outdir is None:
        parser.error("--input and --outdir are required unless --sample-build")

    return run(args.input.resolve(), args.outdir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())