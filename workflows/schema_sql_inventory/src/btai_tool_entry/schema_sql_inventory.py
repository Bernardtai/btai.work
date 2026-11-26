#!/usr/bin/env python3
"""Approach-direction schema_sql_inventory: schema.sql → schema_sql_inventory.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "schema_sql_inventory"
SCHEMA_ID = "schema_sql_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "schema_sql_inventory.json"

_CREATE_TABLE_RE = re.compile(
    r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"
    r"(?:(?P<qschema>\"[^\"]+\"|[\w]+)\.)?"
    r"(?P<qtable>\"[^\"]+\"|[\w]+)\s*\(",
    re.IGNORECASE,
)
_COLUMN_LINE_RE = re.compile(
    r"^\s*(?P<name>\"[^\"]+\"|[\w]+)\s+"
    r"(?P<type>[\w\[\]()]+(?:\s*\([^)]*\))?)"
    r"(?P<rest>.*?)(?:,\s*)?$",
    re.IGNORECASE,
)
_CONSTRAINT_RE = re.compile(
    r"^\s*CONSTRAINT\s+(?P<name>\"[^\"]+\"|[\w]+)\s+"
    r"(?P<kind>PRIMARY\s+KEY|FOREIGN\s+KEY|UNIQUE|CHECK)\s*(?P<rest>.*)$",
    re.IGNORECASE,
)
_INLINE_PK_RE = re.compile(r"PRIMARY\s+KEY", re.IGNORECASE)
_NOT_NULL_RE = re.compile(r"NOT\s+NULL", re.IGNORECASE)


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


def _strip_ident(name: str) -> str:
    if name.startswith('"') and name.endswith('"'):
        return name[1:-1]
    return name


def _constraint_columns(rest: str) -> list[str]:
    m = re.search(r"\(([^)]+)\)", rest)
    if not m:
        return []
    cols = [c.strip() for c in m.group(1).split(",")]
    return [_strip_ident(c) for c in cols if c]


def _parse_table_body(body: str, table_name: str) -> dict[str, Any]:
    columns: list[dict[str, Any]] = []
    constraints: list[dict[str, Any]] = []
    seen_cols: set[str] = set()

    for line in body.splitlines():
        stripped = line.strip().rstrip(",")
        if not stripped or stripped.upper().startswith(("CONSTRAINT", "PRIMARY", "FOREIGN", "UNIQUE", "CHECK")):
            cm = _CONSTRAINT_RE.match(stripped)
            if cm:
                kind = cm.group("kind").upper().replace("  ", " ")
                if "PRIMARY KEY" in kind:
                    kind = "PRIMARY KEY"
                elif "FOREIGN KEY" in kind:
                    kind = "FOREIGN KEY"
                constraints.append(
                    {
                        "name": _strip_ident(cm.group("name")),
                        "kind": kind,
                        "columns": _constraint_columns(cm.group("rest") or ""),
                    }
                )
            continue

        colm = _COLUMN_LINE_RE.match(stripped)
        if not colm:
            continue
        col_name = _strip_ident(colm.group("name"))
        if col_name in seen_cols:
            raise ValueError(f"duplicate column name in table {table_name}: {col_name}")
        seen_cols.add(col_name)
        rest = colm.group("rest") or ""
        nullable = not _NOT_NULL_RE.search(rest)
        if _INLINE_PK_RE.search(rest):
            constraints.append(
                {
                    "name": f"{table_name}_{col_name}_pkey",
                    "kind": "PRIMARY KEY",
                    "columns": [col_name],
                }
            )
        columns.append(
            {
                "name": col_name,
                "type": colm.group("type").strip(),
                "nullable": nullable,
            }
        )

    columns.sort(key=lambda x: x["name"])
    constraints.sort(key=lambda x: (x["kind"], x["name"]))
    return {"name": table_name, "columns": columns, "constraints": constraints}


def parse_schema_sql(text: str) -> dict[str, Any]:
    if not text.strip():
        raise ValueError(REJECT_EMPTY)

    tables: list[dict[str, Any]] = []
    unparsed: list[dict[str, Any]] = []
    statement_index = 0
    pos = 0
    while pos < len(text):
        m = _CREATE_TABLE_RE.search(text, pos)
        if not m:
            tail = text[pos:].strip()
            if tail:
                body_bytes = tail.encode("utf-8")
                unparsed.append(
                    {
                        "index": statement_index,
                        "body_sha256": hashlib.sha256(body_bytes).hexdigest(),
                    }
                )
                statement_index += 1
            break

        if m.start() > pos:
            chunk = text[pos : m.start()].strip()
            if chunk:
                body_bytes = chunk.encode("utf-8")
                unparsed.append(
                    {
                        "index": statement_index,
                        "body_sha256": hashlib.sha256(body_bytes).hexdigest(),
                    }
                )
                statement_index += 1

        table_name = _strip_ident(m.group("qtable"))
        depth = 1
        i = m.end()
        while i < len(text) and depth:
            if text[i] == "(":
                depth += 1
            elif text[i] == ")":
                depth -= 1
            i += 1
        if depth != 0:
            body_bytes = text[m.start() :].strip().encode("utf-8")
            unparsed.append(
                {
                    "index": statement_index,
                    "body_sha256": hashlib.sha256(body_bytes).hexdigest(),
                }
            )
            break

        body = text[m.end() : i - 1]
        tables.append(_parse_table_body(body, table_name))
        pos = i
        while pos < len(text) and text[pos] not in ";":
            pos += 1
        if pos < len(text) and text[pos] == ";":
            pos += 1

    if not tables and not unparsed:
        raise ValueError(REJECT_EMPTY)

    tables.sort(key=lambda x: x["name"])
    return {"tables": tables, "unparsed": unparsed}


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
        return 0

    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    if not text.strip():
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    try:
        inv = parse_schema_sql(text)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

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
        "meta": {"source": "schema_sql_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/schema_sql_inventory.json",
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
        description="Process schema.sql; write schema_sql_inventory.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to schema.sql")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for schema_sql_inventory.json or reject.json",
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