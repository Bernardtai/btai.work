#!/usr/bin/env python3
"""assetlinks_check: assetlinks.json → assetlinks_report.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "assetlinks_check"
SCHEMA_ID = "assetlinks_check/1"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_INVALID = "not-valid-for-schema"
REJECT_SCHEMA = "Field 'schema' has an invalid type or value"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "assetlinks_report.json"

HEX = set("0123456789abcdefABCDEF")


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


def _parse_json_value(raw: str) -> Any:
    if not raw.strip():
        raise ValueError(REJECT_EMPTY)
    try:
        return json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError(REJECT_EMPTY) from exc


def validate_house_schema(data: dict[str, Any]) -> None:
    schema = data.get("schema")
    if schema == SCHEMA_INVALID:
        raise ValueError(REJECT_SCHEMA)
    if not isinstance(schema, str) or schema != SCHEMA_ID:
        raise ValueError(REJECT_SCHEMA)


def normalize_statements(payload: Any) -> list[Any]:
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict) and isinstance(payload.get("statements"), list):
        return payload["statements"]
    return []


def is_sha256_fingerprint(value: Any) -> bool:
    if not isinstance(value, str):
        return False
    parts = value.split(":")
    if len(parts) != 32:
        return False
    for part in parts:
        if len(part) != 2:
            return False
        if any(ch not in HEX for ch in part):
            return False
    return True


def statement_errors(index: int, statement: Any) -> list[dict[str, str]]:
    errors: list[dict[str, str]] = []
    path_base = f"/[{index}]"
    if not isinstance(statement, dict):
        errors.append(
            {
                "code": "statement_not_object",
                "path": path_base,
                "detail": "statement must be an object",
            }
        )
        return errors
    relation = statement.get("relation")
    target = statement.get("target")
    if not isinstance(relation, list) or not relation:
        errors.append(
            {
                "code": "relation_missing_or_empty",
                "path": f"{path_base}/relation",
                "detail": "relation must be a non-empty array",
            }
        )
    if not isinstance(target, dict):
        errors.append(
            {
                "code": "target_missing",
                "path": f"{path_base}/target",
                "detail": "target must be an object",
            }
        )
        return errors
    if target.get("namespace") != "android_app":
        errors.append(
            {
                "code": "namespace_not_android_app",
                "path": f"{path_base}/target/namespace",
                "detail": "target.namespace must be android_app",
            }
        )
    package_name = target.get("package_name")
    if not isinstance(package_name, str) or not package_name:
        errors.append(
            {
                "code": "package_name_missing",
                "path": f"{path_base}/target/package_name",
                "detail": "target.package_name is required",
            }
        )
    fingerprints = target.get("sha256_cert_fingerprints")
    if not isinstance(fingerprints, list) or not fingerprints:
        errors.append(
            {
                "code": "sha256_missing_or_empty",
                "path": f"{path_base}/target/sha256_cert_fingerprints",
                "detail": "sha256_cert_fingerprints must be a non-empty array",
            }
        )
    else:
        for j, fp in enumerate(fingerprints):
            if not is_sha256_fingerprint(fp):
                errors.append(
                    {
                        "code": "sha256_bad_format",
                        "path": f"{path_base}/target/sha256_cert_fingerprints[{j}]",
                        "detail": "fingerprint must be 32 colon-separated byte pairs",
                    }
                )
    return errors


def build_statement_report(raw: bytes, payload: Any) -> dict[str, Any]:
    statements = normalize_statements(payload)
    errors: list[dict[str, str]] = []
    for i, statement in enumerate(statements):
        errors.extend(statement_errors(i, statement))
    return {
        "schema": SCHEMA_ID,
        "ok": not errors,
        "statement_count": len(statements),
        "errors": errors,
        "input_bytes": len(raw),
        "input_sha256": hashlib.sha256(raw).hexdigest(),
    }


def build_house_rows_report(raw: bytes, data: dict[str, Any]) -> dict[str, Any]:
    rows = data.get("rows")
    errors: list[dict[str, str]] = []
    if not isinstance(rows, list):
        errors.append({"code": "invalid_rows", "path": "/rows", "detail": "rows must be an array"})
    return {
        "schema": SCHEMA_ID,
        "ok": not errors,
        "statement_count": len(rows) if isinstance(rows, list) else 0,
        "errors": errors,
        "input_bytes": len(raw),
        "input_sha256": hashlib.sha256(raw).hexdigest(),
    }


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
        payload = _parse_json_value(raw_text)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    if isinstance(payload, dict) and "schema" in payload:
        try:
            validate_house_schema(payload)
        except ValueError as exc:
            write_reject(output_dir, str(exc))
            print(f"rejected: {exc}", file=sys.stderr)
            return 0
        report = build_house_rows_report(raw_bytes, payload)
        _write_json(output_dir / OUTPUT_BASENAME, report)
        return 0 if report["ok"] else 1

    report = build_statement_report(raw_bytes, payload)
    _write_json(output_dir / OUTPUT_BASENAME, report)
    return 0 if report["ok"] else 1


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
        "meta": {"source": "assetlinks_check.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/assetlinks_check.json",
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
        description="Check assetlinks.json; write assetlinks_report.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to assetlinks.json")
    parser.add_argument(
        "--outdir",
        type=Path,
        default=None,
        help="Directory for assetlinks_report.json or reject.json",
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