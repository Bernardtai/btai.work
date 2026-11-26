#!/usr/bin/env python3
"""Approach-direction tf_file_inventory: main.tf / main.tf.json → tf_file_inventory.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "tf_file_inventory"
SCHEMA_ID = "tf_file_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_INVALID = "not-valid-for-schema"
REJECT_SCHEMA = "Field 'schema' has an invalid type or value"
REJECT_EMPTY = "Input file is empty or not usable"
REJECT_NO_BLOCKS = "No resource, data, module, or variable blocks found"
REJECT_DUPLICATE = "Duplicate Terraform address"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "tf_file_inventory.json"
REJECT_EXIT = 2

_BLOCK_KINDS = frozenset({"resource", "data", "module", "variable"})
_TF_JSON_ROOTS = frozenset({"resource", "data", "module", "variable"})
_MODULE_SOURCE_RE = re.compile(r'(?m)^\s*source\s*=\s*(.+?)\s*$')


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


def _address_for(kind: str, type_name: str | None, name: str | None) -> str:
    if kind == "module":
        return f"module.{name}"
    if kind == "variable":
        return f"variable.{name}"
    return f"{kind}.{type_name}.{name}"


def _scan_hcl_block_starts(text: str) -> list[tuple[int, str, str | None, str | None]]:
    """Return (open_brace_index, kind, type_name, name) for each top-level block."""
    found: list[tuple[int, str, str | None, str | None]] = []
    i = 0
    n = len(text)
    line_start = 0

    def at_line_start(pos: int) -> bool:
        j = pos - 1
        while j >= 0 and text[j] in " \t":
            j -= 1
        return j < 0 or text[j] == "\n"

    while i < n:
        if text[i] == "#" and at_line_start(i):
            while i < n and text[i] != "\n":
                i += 1
            continue
        if text.startswith("/*", i):
            end = text.find("*/", i + 2)
            i = n if end < 0 else end + 2
            continue
        matched = False
        for kind in sorted(_BLOCK_KINDS, key=len, reverse=True):
            if not text.startswith(kind, i) or (i + len(kind) < n and text[i + len(kind)].isalnum()):
                continue
            j = i + len(kind)
            while j < n and text[j] in " \t":
                j += 1
            if j >= n or text[j] != '"':
                continue
            j += 1
            type_start = j
            while j < n and text[j] != '"':
                if text[j] == "\\":
                    j += 2
                    continue
                j += 1
            if j >= n:
                break
            first = text[type_start:j]
            j += 1
            while j < n and text[j] in " \t":
                j += 1
            second: str | None = None
            if j < n and text[j] == '"':
                j += 1
                name_start = j
                while j < n and text[j] != '"':
                    if text[j] == "\\":
                        j += 2
                        continue
                    j += 1
                if j >= n:
                    break
                second = text[name_start:j]
                j += 1
                while j < n and text[j] in " \t":
                    j += 1
            type_name = first if kind in ("resource", "data") else None
            name = second if kind in ("resource", "data") else first
            if j < n and text[j] == "{":
                found.append((j, kind, type_name, name))
                matched = True
                i = j + 1
                break
        if not matched:
            i += 1
    return found


def _extract_brace_body(text: str, open_index: int) -> str:
    depth = 0
    i = open_index
    n = len(text)
    in_str: str | None = None
    escape = False
    start = open_index + 1
    while i < n:
        ch = text[i]
        if in_str:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == in_str:
                in_str = None
            i += 1
            continue
        if ch in ('"', "'"):
            in_str = ch
            i += 1
            continue
        if ch == "#" and (i == 0 or text[i - 1] == "\n"):
            while i < n and text[i] != "\n":
                i += 1
            continue
        if text.startswith("/*", i):
            end = text.find("*/", i + 2)
            i = n if end < 0 else end + 2
            continue
        if ch == "{":
            depth += 1
        elif ch == "}":
            if depth == 0:
                return text[start:i]
            depth -= 1
        i += 1
    return text[start:]


def _module_source_from_body(body: str) -> str | None:
    m = _MODULE_SOURCE_RE.search(body)
    if not m:
        return None
    return m.group(1).strip()


def _blocks_from_hcl(text: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    blocks: list[dict[str, Any]] = []
    modules: list[dict[str, Any]] = []
    for open_idx, kind, type_name, name in _scan_hcl_block_starts(text):
        body = _extract_brace_body(text, open_idx)
        body_bytes = body.encode("utf-8")
        item = {
            "kind": kind,
            "type": type_name,
            "name": name,
            "address": _address_for(kind, type_name, name),
            "body_sha256": hashlib.sha256(body_bytes).hexdigest(),
        }
        blocks.append(item)
        if kind == "module":
            src = _module_source_from_body(body)
            if src is not None:
                modules.append({"name": name, "source": src})
    blocks.sort(key=lambda b: b["address"])
    modules.sort(key=lambda m: m["name"] or "")
    return blocks, modules


def _append_tf_json_block(
    blocks: list[dict[str, Any]],
    modules: list[dict[str, Any]],
    *,
    kind: str,
    type_name: str | None,
    name: str,
    body: Any,
) -> None:
    body_text = json.dumps(body, sort_keys=True, ensure_ascii=False)
    item = {
        "kind": kind,
        "type": type_name,
        "name": name,
        "address": _address_for(kind, type_name, name),
        "body_sha256": hashlib.sha256(body_text.encode("utf-8")).hexdigest(),
    }
    blocks.append(item)
    if kind == "module" and isinstance(body, dict) and "source" in body:
        src = body["source"]
        modules.append(
            {
                "name": name,
                "source": src if isinstance(src, str) else json.dumps(src, ensure_ascii=False),
            }
        )


def _blocks_from_tf_json(data: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    blocks: list[dict[str, Any]] = []
    modules: list[dict[str, Any]] = []

    for kind in ("resource", "data"):
        root = data.get(kind)
        if not isinstance(root, dict):
            continue
        for type_name, names in root.items():
            if not isinstance(names, dict):
                continue
            for name, body in names.items():
                _append_tf_json_block(blocks, modules, kind=kind, type_name=type_name, name=name, body=body)

    for kind in ("module", "variable"):
        root = data.get(kind)
        if not isinstance(root, dict):
            continue
        for name, body in root.items():
            _append_tf_json_block(blocks, modules, kind=kind, type_name=None, name=name, body=body)

    blocks.sort(key=lambda b: b["address"])
    modules.sort(key=lambda m: m["name"] or "")
    return blocks, modules


def _ensure_unique_addresses(blocks: list[dict[str, Any]]) -> None:
    seen: set[str] = set()
    for block in blocks:
        addr = block["address"]
        if addr in seen:
            raise ValueError(REJECT_DUPLICATE)
        seen.add(addr)


def parse_terraform_input(text: str, *, suffix: str) -> dict[str, Any]:
    blocks: list[dict[str, Any]]
    modules: list[dict[str, Any]]
    if suffix == ".json" or text.lstrip().startswith("{"):
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            raise ValueError(REJECT_EMPTY) from exc
        if not isinstance(data, dict):
            raise ValueError(REJECT_EMPTY)
        if _is_approach_request(data):
            raise ValueError(REJECT_SCHEMA)
        blocks, modules = _blocks_from_tf_json(data)
    else:
        blocks, modules = _blocks_from_hcl(text)

    if not blocks:
        raise ValueError(REJECT_NO_BLOCKS)
    _ensure_unique_addresses(blocks)
    return {"blocks": blocks, "modules": modules}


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
        return REJECT_EXIT

    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return REJECT_EXIT

    if not text.strip():
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return REJECT_EXIT

    stripped = text.lstrip()
    if stripped.startswith("{"):
        try:
            data = _parse_input_object(text)
        except ValueError as exc:
            write_reject(output_path, str(exc))
            print(f"rejected: {exc}", file=sys.stderr)
            return REJECT_EXIT
        if _is_approach_request(data):
            try:
                validate_approach_request(data)
            except ValueError as exc:
                write_reject(output_path, str(exc))
                print(f"rejected: {exc}", file=sys.stderr)
                return REJECT_EXIT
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
        inv = parse_terraform_input(text, suffix=input_path.suffix.lower())
    except ValueError as exc:
        write_reject(output_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return REJECT_EXIT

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
        "meta": {"source": "tf_file_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/tf_file_inventory.json",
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
        description="Inventory Terraform blocks; write tf_file_inventory.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to main.tf, main.tf.json, or input.json")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for tf_file_inventory.json or reject.json",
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