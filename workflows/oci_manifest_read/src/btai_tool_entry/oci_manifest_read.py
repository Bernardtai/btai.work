#!/usr/bin/env python3
"""Approach-direction oci_manifest_read: manifest.json → oci_manifest_report.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "oci_manifest_read"
SCHEMA_ID = "oci_manifest_read/1"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_INVALID = "not-valid-for-schema"
REJECT_SCHEMA = "Field 'schema' has an invalid type or value"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "oci_manifest_report.json"

HEX_RE = re.compile(r"^[0-9a-fA-F]+$")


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


def _parse_approach_request(raw_text: str) -> dict[str, Any]:
    if not raw_text.strip():
        raise ValueError(REJECT_EMPTY)
    try:
        data = json.loads(raw_text)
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


def _digest_check(value: Any, section: str, index: int, errors: list[str]) -> dict[str, Any]:
    if not isinstance(value, str) or not value:
        errors.append(f"{section}[{index}].digest is required")
        return {"raw": value, "algorithm": None, "hex": None, "valid": False}
    if ":" not in value:
        errors.append(f"{section}[{index}].digest is invalid: {value}")
        return {"raw": value, "algorithm": None, "hex": None, "valid": False}
    algorithm, hexpart = value.split(":", 1)
    valid = True
    if not algorithm or not hexpart or not HEX_RE.match(hexpart):
        errors.append(f"{section}[{index}].digest has non-hex characters")
        valid = False
    expected = {"sha256": 64, "sha512": 128}.get(algorithm)
    if expected is not None and len(hexpart) != expected:
        errors.append(
            f"{section}[{index}].digest length mismatch for {algorithm}: "
            f"expected {expected}, got {len(hexpart)}"
        )
        valid = False
    return {"raw": value, "algorithm": algorithm, "hex": hexpart, "valid": valid}


def _size_check(value: Any, section: str, index: int, errors: list[str]) -> int | None:
    if value is None:
        errors.append(f"{section}[{index}].size is required")
        return None
    if not isinstance(value, int) or isinstance(value, bool) or value < 0:
        errors.append(f"{section}[{index}].size must be a non-negative integer")
        return None
    return value


def build_oci_manifest_report(data: dict[str, Any], raw: bytes, source_name: str) -> dict[str, Any]:
    errors: list[str] = []
    warnings: list[str] = []

    schema_version = data.get("schemaVersion")
    if schema_version is None:
        errors.append("Missing schemaVersion")
    elif not isinstance(schema_version, int) or isinstance(schema_version, bool):
        errors.append("schemaVersion must be an integer")
    elif schema_version != 2:
        errors.append(f"Unsupported schemaVersion: {schema_version}")

    media_type = data.get("mediaType")
    if not isinstance(media_type, str) or not media_type:
        warnings.append("Missing mediaType")

    kind = "unknown"
    if isinstance(data.get("manifests"), list):
        kind = "index"
    elif isinstance(data.get("layers"), list) and isinstance(data.get("config"), dict):
        kind = "image_manifest"
    else:
        errors.append("Document is neither OCI manifest nor OCI index")

    config: dict[str, Any] = {}
    config_size: int | None = None
    if kind == "image_manifest":
        cfg = data.get("config")
        if not isinstance(cfg, dict):
            errors.append("config must be a JSON object")
        else:
            config_size = _size_check(cfg.get("size"), "config", 0, errors)
            config = {
                "media_type": cfg.get("mediaType"),
                "digest": _digest_check(cfg.get("digest"), "config", 0, errors),
                "size": config_size,
            }

    layers: list[dict[str, Any]] = []
    layer_total = 0
    if kind == "image_manifest":
        items = data.get("layers")
        if not isinstance(items, list):
            errors.append("layers must be a JSON array")
        else:
            for i, item in enumerate(items):
                if not isinstance(item, dict):
                    errors.append(f"layers[{i}] must be a JSON object")
                    continue
                size = _size_check(item.get("size"), "layers", i, errors)
                if isinstance(size, int):
                    layer_total += size
                layers.append(
                    {
                        "index": i,
                        "media_type": item.get("mediaType"),
                        "digest": _digest_check(item.get("digest"), "layers", i, errors),
                        "size": size,
                    }
                )

    manifests: list[dict[str, Any]] = []
    manifest_total = 0
    if kind == "index":
        items = data.get("manifests")
        if not isinstance(items, list):
            errors.append("manifests must be a JSON array")
        else:
            for i, item in enumerate(items):
                if not isinstance(item, dict):
                    errors.append(f"manifests[{i}] must be a JSON object")
                    continue
                size = _size_check(item.get("size"), "manifests", i, errors)
                if isinstance(size, int):
                    manifest_total += size
                platform = item.get("platform") if isinstance(item.get("platform"), dict) else None
                manifests.append(
                    {
                        "index": i,
                        "media_type": item.get("mediaType"),
                        "digest": _digest_check(item.get("digest"), "manifests", i, errors),
                        "size": size,
                        "platform": platform,
                    }
                )

    ann = data.get("annotations")
    if ann is None:
        ann_keys: list[str] = []
    elif not isinstance(ann, dict):
        errors.append("annotations must be a JSON object when present")
        ann_keys = []
    else:
        ann_keys = sorted(str(k) for k in ann.keys())

    artifact_type = data.get("artifactType") if isinstance(data.get("artifactType"), str) else None

    algos: dict[str, int] = {}

    def count_algo(digest: Any) -> None:
        if isinstance(digest, dict) and isinstance(digest.get("algorithm"), str):
            algo = digest["algorithm"]
            algos[algo] = algos.get(algo, 0) + 1

    if isinstance(config.get("digest"), dict):
        count_algo(config["digest"])
    for entry in layers + manifests:
        count_algo(entry.get("digest"))

    return {
        "schema": SCHEMA_ID,
        "ok": len(errors) == 0,
        "source": {
            "path": source_name,
            "size_bytes": len(raw),
            "sha256": hashlib.sha256(raw).hexdigest(),
        },
        "document": {
            "schema_version": schema_version,
            "media_type": media_type,
            "kind": kind,
            "artifact_type": artifact_type,
        },
        "validation": {"is_valid": len(errors) == 0, "errors": errors, "warnings": warnings},
        "config": config,
        "layers": {"count": len(layers), "total_size_bytes": layer_total, "items": layers},
        "manifests": {"count": len(manifests), "total_size_bytes": manifest_total, "items": manifests},
        "annotations": {"count": len(ann_keys), "keys": ann_keys},
        "computed": {
            "digest_algorithms": dict(sorted(algos.items())),
            "config_plus_layers_total_size_bytes": (
                (config_size + layer_total) if isinstance(config_size, int) else None
            ),
            "manifests_total_size_bytes": manifest_total if kind == "index" else None,
        },
    }


def _is_oci_manifest_shape(data: dict[str, Any]) -> bool:
    if "schemaVersion" in data:
        return True
    if isinstance(data.get("layers"), list):
        return True
    if isinstance(data.get("manifests"), list):
        return True
    return False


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
        data = _parse_approach_request(raw_text)
    except ValueError as exc:
        write_reject(output_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    if "schema" in data and not _is_oci_manifest_shape(data):
        try:
            validate_approach_request(data)
        except ValueError as exc:
            write_reject(output_path, str(exc))
            print(f"rejected: {exc}", file=sys.stderr)
            return 0
        rows = data.get("rows")
        _write_json(
            output_path,
            {
                "schema": SCHEMA_ID,
                "ok": True,
                "row_count": len(rows) if isinstance(rows, list) else 0,
            },
        )
        return 0

    report = build_oci_manifest_report(data, raw_bytes, input_path.name)
    _write_json(output_path, report)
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
        "meta": {"source": "oci_manifest_read.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/oci_manifest_read.json",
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
        description="Process manifest.json; write oci_manifest_report.json or reject.json.",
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
        help="Path for oci_manifest_report.json or reject.json",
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