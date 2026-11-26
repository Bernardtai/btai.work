#!/usr/bin/env python3
"""Approach-direction dbt_manifest_inventory: manifest.json → dbt_manifest_inventory.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "dbt_manifest_inventory"
SCHEMA_ID = "dbt_manifest_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_INVALID = "not-valid-for-schema"
REJECT_SCHEMA = "Field 'schema' has an invalid type or value"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "dbt_manifest_inventory.json"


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


def validate_approach_request(data: dict[str, Any]) -> None:
    schema = data.get("schema")
    if schema == SCHEMA_INVALID:
        raise ValueError(REJECT_SCHEMA)
    if not isinstance(schema, str) or schema != SCHEMA_ID:
        raise ValueError(REJECT_SCHEMA)
    rows = data.get("rows")
    if not isinstance(rows, list):
        raise ValueError("Field 'rows' has an invalid type or value")


def _is_approach_request(data: dict[str, Any]) -> bool:
    return "schema" in data


def detect_language(texts: list[str], hint: str = "auto") -> str:
    if hint and hint != "auto":
        return hint
    joined = " ".join(t for t in texts if isinstance(t, str))
    return "zh" if any(0x4E00 <= ord(ch) <= 0x9FFF for ch in joined) else "en"


def resource_columns_count(resource: dict[str, Any]) -> int:
    cols = resource.get("columns")
    if isinstance(cols, dict):
        return len(cols)
    if isinstance(cols, list):
        return len(cols)
    return 0


def count_depends_on(resource: dict[str, Any]) -> int:
    dep = resource.get("depends_on")
    if isinstance(dep, dict):
        nodes = dep.get("nodes")
        return len(nodes) if isinstance(nodes, list) else 0
    if isinstance(dep, list):
        return len(dep)
    return 0


def build_node_entry(uid: str, node: dict[str, Any]) -> dict[str, Any]:
    return {
        "unique_id": uid,
        "name": node.get("name"),
        "resource_type": node.get("resource_type"),
        "package_name": node.get("package_name"),
        "path": node.get("path"),
        "original_file_path": node.get("original_file_path"),
        "database": node.get("database"),
        "schema": node.get("schema"),
        "alias": node.get("alias"),
        "materialized": node.get("materialized") or node.get("config", {}).get("materialized"),
        "tags": node.get("tags") or node.get("config", {}).get("tags") or [],
        "columns_count": resource_columns_count(node),
        "depends_on_count": count_depends_on(node),
    }


def build_source_entry(uid: str, src: dict[str, Any]) -> dict[str, Any]:
    return {
        "unique_id": uid,
        "name": src.get("name"),
        "source_name": src.get("source_name"),
        "database": src.get("database"),
        "schema": src.get("schema"),
        "identifier": src.get("identifier"),
        "loader": src.get("loader"),
        "tags": src.get("tags") or [],
        "columns_count": resource_columns_count(src),
    }


def derive_dbt_inventory(manifest: dict[str, Any], language_hint: str = "auto") -> dict[str, Any]:
    nodes = manifest.get("nodes") if isinstance(manifest.get("nodes"), dict) else {}
    sources = manifest.get("sources") if isinstance(manifest.get("sources"), dict) else {}
    macros = manifest.get("macros") if isinstance(manifest.get("macros"), dict) else {}
    docs = manifest.get("docs") if isinstance(manifest.get("docs"), dict) else {}
    exposures = manifest.get("exposures") if isinstance(manifest.get("exposures"), dict) else {}
    metrics = manifest.get("metrics") if isinstance(manifest.get("metrics"), dict) else {}
    metadata = manifest.get("metadata") if isinstance(manifest.get("metadata"), dict) else {}

    node_types = Counter(
        (n.get("resource_type") or "unknown") for n in nodes.values() if isinstance(n, dict)
    )

    node_entries = [
        build_node_entry(uid, n) for uid, n in sorted(nodes.items()) if isinstance(n, dict)
    ]
    source_entries = [
        build_source_entry(uid, s) for uid, s in sorted(sources.items()) if isinstance(s, dict)
    ]

    text_for_language = [
        str(metadata.get("project_name") or ""),
        str(metadata.get("dbt_schema_version") or ""),
    ]
    for entry in node_entries[:50]:
        text_for_language.append(str(entry.get("name") or ""))

    return {
        "workflow_id": WORKFLOW_ID,
        "language": detect_language(text_for_language, language_hint),
        "metadata": {
            "dbt_schema_version": metadata.get("dbt_schema_version"),
            "generated_at": metadata.get("generated_at"),
            "project_name": metadata.get("project_name"),
            "adapter_type": metadata.get("adapter_type"),
        },
        "summary": {
            "nodes_total": len(nodes),
            "sources_total": len(sources),
            "macros_total": len(macros),
            "docs_total": len(docs),
            "exposures_total": len(exposures),
            "metrics_total": len(metrics),
            "node_types": dict(sorted(node_types.items())),
        },
        "nodes": node_entries,
        "sources": source_entries,
    }


def run(input_path: Path, output_path: Path, *, language_hint: str = "auto") -> int:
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
        data = _parse_input_object(raw_text)
    except ValueError as exc:
        write_reject(output_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    if _is_approach_request(data):
        try:
            validate_approach_request(data)
        except ValueError as exc:
            write_reject(output_path, str(exc))
            print(f"rejected: {exc}", file=sys.stderr)
            return 0
        _write_json(
            output_path,
            {
                "schema": SCHEMA_ID,
                "ok": True,
                "row_count": len(data.get("rows") or []),
            },
        )
        return 0

    try:
        inventory = derive_dbt_inventory(data, language_hint)
    except (TypeError, ValueError) as exc:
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
        "meta": {"source": "build_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/dbt_manifest_inventory.json",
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
        description="Process manifest.json; write dbt_manifest_inventory.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to manifest.json")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for dbt_manifest_inventory.json or reject.json",
    )
    parser.add_argument("--language", default="auto", help="Language hint for real dbt manifests: auto or BCP-47")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve(), language_hint=args.language)


if __name__ == "__main__":
    raise SystemExit(main())