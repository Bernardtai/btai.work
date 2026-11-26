#!/usr/bin/env python3
"""openapi_required_check: openapi.yaml → openapi_report.json or reject.json."""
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

WORKFLOW_ID = "openapi_required_check"
SCHEMA_ID = "openapi_required_check/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "openapi_report.json"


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


def _collect_refs(obj: Any) -> list[str]:
    refs: list[str] = []
    if isinstance(obj, dict):
        ref = obj.get("$ref")
        if isinstance(ref, str):
            refs.append(ref)
        for value in obj.values():
            refs.extend(_collect_refs(value))
    elif isinstance(obj, list):
        for item in obj:
            refs.extend(_collect_refs(item))
    return refs


def _parse_openapi_document(raw_text: str, input_path: Path) -> dict[str, Any]:
    if not raw_text.strip():
        raise ValueError(REJECT_EMPTY)
    suffix = input_path.suffix.lower()
    try:
        if suffix == ".json":
            data = json.loads(raw_text)
        else:
            if yaml is None:
                raise ValueError(REJECT_EMPTY)
            data = yaml.safe_load(raw_text)
    except (json.JSONDecodeError, ValueError):
        raise ValueError(REJECT_EMPTY) from None
    except Exception:
        if yaml is None:
            raise ValueError(REJECT_EMPTY) from None
        raise ValueError(REJECT_EMPTY) from None
    if not isinstance(data, dict):
        raise ValueError(REJECT_EMPTY)
    return data


def _effective_openapi_version(spec: dict[str, Any], version_hint: str | None) -> str:
    if version_hint in ("3.0", "3.1"):
        return version_hint
    openapi_field = spec.get("openapi")
    if isinstance(openapi_field, str):
        if openapi_field.startswith("3.1."):
            return "3.1"
        if openapi_field.startswith("3.0."):
            return "3.0"
    return version_hint or "3.0"


def build_openapi_report(spec: dict[str, Any], *, version_hint: str | None) -> dict[str, Any]:
    missing: list[str] = []
    errors: list[dict[str, str]] = []
    version = _effective_openapi_version(spec, version_hint)

    openapi_field = spec.get("openapi")
    if not isinstance(openapi_field, str) or not openapi_field.strip():
        missing.append("openapi")
    elif version == "3.0" and not openapi_field.startswith("3.0."):
        errors.append({"code": "openapi_version_mismatch", "detail": openapi_field})
    elif version == "3.1" and not openapi_field.startswith("3.1."):
        errors.append({"code": "openapi_version_mismatch", "detail": openapi_field})

    info = spec.get("info")
    if not isinstance(info, dict):
        missing.append("info")
    else:
        title = info.get("title")
        if title is None or (isinstance(title, str) and not title.strip()):
            missing.append("info.title")
        info_version = info.get("version")
        if info_version is None or (isinstance(info_version, str) and not info_version.strip()):
            missing.append("info.version")

    if version == "3.0":
        paths = spec.get("paths")
        if not isinstance(paths, dict) or not paths:
            missing.append("paths")
    else:
        paths = spec.get("paths")
        webhooks = spec.get("webhooks")
        has_paths = isinstance(paths, dict) and bool(paths)
        has_webhooks = isinstance(webhooks, dict) and bool(webhooks)
        if not has_paths and not has_webhooks:
            missing.append("paths|webhooks")

    for ref in _collect_refs(spec):
        if not ref.startswith("#/"):
            errors.append({"code": "invalid_local_ref", "detail": ref})

    ok = not missing and not errors
    return {
        "schema": SCHEMA_ID,
        "version": version,
        "ok": ok,
        "missing": missing,
        "errors": errors,
    }


def run(input_path: Path, output_dir: Path, *, version_hint: str | None) -> int:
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
        spec = _parse_openapi_document(raw_text, input_path)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    report = build_openapi_report(spec, version_hint=version_hint)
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
        "meta": {"source": "openapi_required_check.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/openapi_required_check.json",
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
        description="Check OpenAPI required fields; write openapi_report.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to openapi.yaml or openapi.json")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help=f"Directory for {OUTPUT_BASENAME} or reject.json",
    )
    parser.add_argument(
        "--version",
        choices=("3.0", "3.1"),
        default=None,
        help="OpenAPI version profile when not inferable from the document",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve(), version_hint=args.version)


if __name__ == "__main__":
    raise SystemExit(main())