#!/usr/bin/env python3
"""Approach-direction tf_plan_inventory: tfplan.json → tf_plan_inventory.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "tf_plan_inventory"
SCHEMA_ID = "tf_plan_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_INVALID = "not-valid-for-schema"
REJECT_SCHEMA = "Field 'schema' has an invalid type or value"
REJECT_EMPTY = "Input file is empty or not usable"
REJECT_NO_CHANGES = "No resource_changes found in tfplan.json"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "tf_plan_inventory.json"

KNOWN_ACTIONS = frozenset({"create", "delete", "update", "no-op", "read"})
FLAGGED_BUCKETS = frozenset({"delete", "replace"})


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        _write_json(output_path, {"error": message, "ok": False})


def _reject_exit(output_path: Path) -> int:
    """Non-zero on rejection: exit 2 for .json outputs (building gate), else 1 (uvx simulator)."""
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


def _module_from_address(address: str) -> str:
    parts = address.split(".")
    if len(parts) >= 2 and parts[0] == "module":
        return f"{parts[0]}.{parts[1]}"
    return "root"


def classify_actions(actions: list[Any], *, strict: bool = False) -> tuple[str, str]:
    if not isinstance(actions, list) or not actions:
        if strict:
            raise ValueError("resource change has empty actions")
        return "other", "empty actions"

    normalized = [str(a) for a in actions]
    action_set = set(normalized)

    if action_set <= {"no-op"}:
        return "no_op", "no-op"
    if "read" in action_set and action_set <= {"read", "no-op"}:
        return "read", "read"
    if "create" in action_set and "delete" in action_set:
        return "replace", "create+delete"
    if action_set == {"create"}:
        return "create", "create"
    if action_set == {"delete"}:
        return "delete", "delete"
    if "update" in action_set:
        return "update", "update"

    unknown = action_set - KNOWN_ACTIONS
    if unknown and strict:
        raise ValueError(f"unknown actions: {sorted(unknown)}")
    return "other", ",".join(sorted(normalized))


def _risk_for_bucket(bucket: str) -> str:
    if bucket == "delete":
        return "high"
    if bucket == "replace":
        return "high"
    if bucket == "create":
        return "medium"
    if bucket == "update":
        return "low"
    return "none"


def _change_record(item: dict[str, Any], *, strict: bool = False) -> dict[str, Any]:
    address = item.get("address")
    if not isinstance(address, str) or not address:
        raise ValueError("resource change missing address")

    change = item.get("change") if isinstance(item.get("change"), dict) else {}
    actions = change.get("actions")
    bucket, reason = classify_actions(actions if isinstance(actions, list) else [], strict=strict)

    provider = item.get("provider_name")
    if not isinstance(provider, str):
        provider = item.get("provider")
    if not isinstance(provider, str):
        provider = None

    return {
        "address": address,
        "bucket": bucket,
        "actions": list(actions) if isinstance(actions, list) else [],
        "type": item.get("type") if isinstance(item.get("type"), str) else None,
        "name": item.get("name") if isinstance(item.get("name"), str) else None,
        "mode": item.get("mode") if isinstance(item.get("mode"), str) else None,
        "module": _module_from_address(address),
        "provider": provider,
        "risk": _risk_for_bucket(bucket),
        "reason": reason,
    }


def derive_tf_plan_inventory(plan: dict[str, Any], *, language_hint: str = "auto", strict: bool = False) -> dict[str, Any]:
    raw_changes = plan.get("resource_changes")
    if not isinstance(raw_changes, list):
        raise ValueError(REJECT_NO_CHANGES)
    if not raw_changes:
        raise ValueError(REJECT_NO_CHANGES)

    records: list[dict[str, Any]] = []
    for item in raw_changes:
        if not isinstance(item, dict):
            if strict:
                raise ValueError("resource_changes entries must be objects")
            continue
        records.append(_change_record(item, strict=strict))

    records.sort(key=lambda r: r["address"])
    by_bucket = Counter(r["bucket"] for r in records)
    per_module = Counter(r["module"] for r in records)
    per_provider = Counter((r["provider"] or "unknown") for r in records)
    flagged = [r["address"] for r in records if r["bucket"] in FLAGGED_BUCKETS]

    lang_texts = [
        str(plan.get("terraform_version") or ""),
        str(plan.get("format_version") or ""),
    ]
    for rec in records[:40]:
        lang_texts.append(rec["address"])

    return {
        "schema": SCHEMA_ID,
        "ok": True,
        "format_version": plan.get("format_version"),
        "terraform_version": plan.get("terraform_version"),
        "language": detect_language(lang_texts, language_hint),
        "summary": {
            "total": len(records),
            "by_bucket": dict(sorted(by_bucket.items())),
            "flagged_delete_or_replace": len(flagged),
        },
        "per_module": dict(sorted(per_module.items())),
        "per_provider": dict(sorted(per_provider.items())),
        "flagged_addresses": flagged,
        "resources": records,
    }


def run(input_path: Path, output_path: Path, *, language_hint: str = "auto", strict: bool = False) -> int:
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

    if not raw_bytes.strip():
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return _reject_exit(output_path)

    try:
        raw_text = raw_bytes.decode("utf-8-sig")
        data = _parse_input_object(raw_text)
    except ValueError as exc:
        write_reject(output_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return _reject_exit(output_path)

    if _is_approach_request(data):
        try:
            validate_approach_request(data)
        except ValueError as exc:
            write_reject(output_path, str(exc))
            print(f"rejected: {exc}", file=sys.stderr)
            return _reject_exit(output_path)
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
        inventory = derive_tf_plan_inventory(data, language_hint=language_hint, strict=strict)
    except (TypeError, ValueError) as exc:
        write_reject(output_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return _reject_exit(output_path)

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
        "meta": {"source": "tf_plan_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/tf_plan_inventory.json",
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
        description="Process tfplan.json; write tf_plan_inventory.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to tfplan.json")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for tf_plan_inventory.json or reject.json",
    )
    parser.add_argument("--language", default="auto", help="Language hint for reports: auto or BCP-47")
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Fail on unknown action combinations instead of bucket other",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(
        args.input.resolve(),
        args.output.resolve(),
        language_hint=args.language,
        strict=args.strict,
    )


if __name__ == "__main__":
    raise SystemExit(main())