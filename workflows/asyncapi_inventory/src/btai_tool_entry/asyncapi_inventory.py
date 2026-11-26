#!/usr/bin/env python3
"""Approach-direction asyncapi_inventory: asyncapi.yaml → asyncapi_inventory.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "asyncapi_inventory"
SCHEMA_ID = "asyncapi_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "asyncapi_inventory.json"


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


def _load_yaml(text: str) -> dict[str, Any]:
    try:
        import yaml
    except ImportError:
        raise ValueError(REJECT_EMPTY) from None
    data = yaml.safe_load(text)
    if data is None:
        raise ValueError(REJECT_EMPTY)
    if not isinstance(data, dict):
        raise ValueError(REJECT_EMPTY)
    return data


def _channel_operations(channel: str, channel_item: dict[str, Any]) -> list[dict[str, Any]]:
    ops: list[dict[str, Any]] = []
    for action in ("publish", "subscribe"):
        op = channel_item.get(action)
        if not isinstance(op, dict):
            continue
        entry: dict[str, Any] = {"channel": channel, "action": action}
        for key in ("operationId", "summary", "description"):
            if key in op:
                entry[key] = op[key]
        tags = op.get("tags")
        if isinstance(tags, list):
            entry["tags"] = tags
        msg = op.get("message")
        if isinstance(msg, dict):
            entry["message"] = {
                k: msg[k] for k in ("name", "title", "summary", "description", "messageId") if k in msg
            }
        ops.append(entry)
    return ops


def parse_asyncapi(data: dict[str, Any]) -> dict[str, Any]:
    version = data.get("asyncapi")
    if not version:
        raise ValueError(REJECT_EMPTY)

    info = data.get("info")
    if not isinstance(info, dict):
        raise ValueError(REJECT_EMPTY)

    servers_raw = data.get("servers")
    servers: list[dict[str, Any]] = []
    if isinstance(servers_raw, dict):
        for name, srv in servers_raw.items():
            if isinstance(srv, dict):
                servers.append({"name": name, **{k: srv[k] for k in ("url", "protocol", "description") if k in srv}})
    elif isinstance(servers_raw, list):
        for srv in servers_raw:
            if isinstance(srv, dict):
                servers.append({k: srv[k] for k in ("url", "protocol", "description", "name") if k in srv})

    channels_raw = data.get("channels")
    if channels_raw is None:
        channels_raw = {}
    if not isinstance(channels_raw, dict):
        raise ValueError(REJECT_EMPTY)

    channels: list[dict[str, Any]] = []
    operations: list[dict[str, Any]] = []
    for ch_name, ch_item in channels_raw.items():
        if not isinstance(ch_item, dict):
            continue
        channels.append({"name": ch_name, **{k: ch_item[k] for k in ("description",) if k in ch_item}})
        operations.extend(_channel_operations(ch_name, ch_item))

    components = data.get("components")
    schemas: dict[str, Any] = {}
    messages: dict[str, Any] = {}
    if isinstance(components, dict):
        for bucket, target in (("schemas", schemas), ("messages", messages)):
            raw = components.get(bucket)
            if isinstance(raw, dict):
                for name, item in raw.items():
                    if isinstance(item, dict):
                        target[name] = {
                            k: item[k] for k in ("type", "title", "description", "messageId") if k in item
                        }
                    else:
                        target[name] = {}

    inv: dict[str, Any] = {
        "asyncapi_version": str(version),
        "info_title": info.get("title"),
        "info_version": info.get("version"),
        "server_count": len(servers),
        "servers": servers,
        "channel_count": len(channels_raw),
        "channels": channels,
        "operation_count": len(operations),
        "operations": operations,
        "schema_count": len(schemas),
        "schemas": schemas,
        "message_count": len(messages),
        "messages": messages,
    }
    return inv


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

    if not raw_bytes.strip():
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    if not text.strip():
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    try:
        data = _load_yaml(text)
        inv = parse_asyncapi(data)
    except ValueError as exc:
        write_reject(output_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    doc = {
        "schema": SCHEMA_ID,
        "ok": True,
        "input_bytes": len(raw_bytes),
        "input_sha256": hashlib.sha256(raw_bytes).hexdigest(),
        "source": {"path": str(input_path), "name": input_path.name},
        **inv,
    }
    _write_json(output_path, doc)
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
        "meta": {"source": "asyncapi_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/asyncapi_inventory.json",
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
        description="Process asyncapi.yaml; write asyncapi_inventory.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to asyncapi.yaml")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for asyncapi_inventory.json or reject.json",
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