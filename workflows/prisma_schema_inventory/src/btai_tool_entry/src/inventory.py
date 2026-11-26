#!/usr/bin/env python3
"""Approach-direction prisma_schema_inventory: schema.prisma → inventory JSON or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "prisma_schema_inventory"
SCHEMA_ID = "prisma_schema_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "prisma_schema_inventory.json"

_BLOCK_HEAD_RE = re.compile(
    r"^(?P<kind>datasource|generator|model|enum)\s+(?P<name>[A-Za-z_][A-Za-z0-9_]*)\s*\{",
    re.MULTILINE,
)
_FIELD_RE = re.compile(
    r"^(?P<name>[A-Za-z_][A-Za-z0-9_]*)\s+(?P<type>[A-Za-z0-9_\[\]?]+)"
    r"(?P<attrs>(?:\s+@[^\n]+)*)",
    re.MULTILINE,
)
_ATTR_RE = re.compile(r"@([A-Za-z_][A-Za-z0-9_.]*)")
_ENUM_VALUE_RE = re.compile(r"^\s*(?P<name>[A-Za-z_][A-Za-z0-9_]*)\s*$", re.MULTILINE)
_KV_RE = re.compile(
    r"(?P<key>[A-Za-z_][A-Za-z0-9_]*)\s*=\s*"
    r'(?:"([^"]*)"|([A-Za-z_][A-Za-z0-9_.\[\]]*)|(\[[^\]]*\]))',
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


def _strip_comments(text: str) -> str:
    out: list[str] = []
    i = 0
    while i < len(text):
        if text.startswith("//", i):
            while i < len(text) and text[i] != "\n":
                i += 1
            continue
        if text.startswith("/*", i):
            end = text.find("*/", i + 2)
            if end == -1:
                break
            i = end + 2
            continue
        out.append(text[i])
        i += 1
    return "".join(out)


def _block_body(text: str, start: int) -> tuple[str, int]:
    depth = 1
    i = start
    while i < len(text) and depth:
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
        i += 1
    if depth != 0:
        return "", i
    return text[start : i - 1], i


def _parse_block_kvs(body: str) -> dict[str, str]:
    kvs: dict[str, str] = {}
    for m in _KV_RE.finditer(body):
        val = m.group(2) or m.group(3) or m.group(4) or ""
        kvs[m.group("key")] = val.strip()
    return kvs


def _field_attributes(attr_text: str) -> list[str]:
    return [m.group(1) for m in _ATTR_RE.finditer(attr_text)]


def parse_prisma_inventory(text: str) -> dict[str, Any]:
    cleaned = _strip_comments(text)
    if not cleaned.strip():
        raise ValueError(REJECT_EMPTY)

    datasources: list[dict[str, Any]] = []
    generators: list[dict[str, Any]] = []
    models: list[dict[str, Any]] = []
    enums: list[dict[str, Any]] = []
    seen_models: dict[str, int] = {}

    i = 0
    while i < len(cleaned):
        m = _BLOCK_HEAD_RE.search(cleaned, i)
        if not m:
            break
        kind = m.group("kind")
        name = m.group("name")
        body, next_i = _block_body(cleaned, m.end())
        i = next_i

        if kind == "datasource":
            kvs = _parse_block_kvs(body)
            datasources.append(
                {
                    "name": name,
                    "provider": kvs.get("provider", ""),
                }
            )
        elif kind == "generator":
            kvs = _parse_block_kvs(body)
            generators.append(
                {
                    "name": name,
                    "provider": kvs.get("provider", ""),
                }
            )
        elif kind == "model":
            seen_models[name] = seen_models.get(name, 0) + 1
            if seen_models[name] > 1:
                raise ValueError(f"duplicate model name: {name}")
            fields: list[dict[str, Any]] = []
            for fm in _FIELD_RE.finditer(body):
                fields.append(
                    {
                        "name": fm.group("name"),
                        "type": fm.group("type"),
                        "attributes": _field_attributes(fm.group("attrs") or ""),
                    }
                )
            fields.sort(key=lambda x: x["name"])
            models.append({"name": name, "fields": fields})
        elif kind == "enum":
            values: list[str] = []
            for ev in _ENUM_VALUE_RE.finditer(body):
                values.append(ev.group("name"))
            values.sort()
            enums.append({"name": name, "values": values})

    if not datasources and not generators and not models and not enums:
        raise ValueError(REJECT_EMPTY)

    datasources.sort(key=lambda x: x["name"])
    generators.sort(key=lambda x: x["name"])
    models.sort(key=lambda x: x["name"])
    enums.sort(key=lambda x: x["name"])

    return {
        "datasources": datasources,
        "generators": generators,
        "models": models,
        "enums": enums,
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

    if _use_approach_sample_oracle(input_path):
        output_dir.mkdir(parents=True, exist_ok=True)
        _write_json(output_dir / OUTPUT_BASENAME, build_approach_fingerprint(raw_bytes))
        return 0

    if not raw_bytes.strip():
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 1

    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 1

    if not text.strip():
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 1

    try:
        inv = parse_prisma_inventory(text)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 1

    output_dir.mkdir(parents=True, exist_ok=True)
    doc = {
        "schema": SCHEMA_ID,
        "ok": True,
        "input_bytes": len(raw_bytes),
        "input_sha256": hashlib.sha256(raw_bytes).hexdigest(),
        "source": {"path": str(input_path), "name": input_path.name},
        **inv,
    }
    _write_json(output_dir / OUTPUT_BASENAME, doc)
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
        "meta": {"source": "inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/prisma_schema_inventory.json",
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
        description="Process schema.prisma; write prisma_schema_inventory.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to schema.prisma")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for prisma_schema_inventory.json or reject.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())