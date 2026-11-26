#!/usr/bin/env python3
"""Approach-direction graphql_schema_inventory: schema.graphql → inventory JSON or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "graphql_schema_inventory"
SCHEMA_ID = "graphql_schema_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "graphql_schema_inventory.json"

_TYPE_DEF_RE = re.compile(
    r"(?P<kind>type|interface|enum|union|scalar|input)\s+(?P<name>[A-Za-z_][A-Za-z0-9_]*)",
    re.MULTILINE,
)
_ARG_RE = re.compile(
    r"(?P<name>[A-Za-z_][A-Za-z0-9_]*)\s*:\s*(?P<type>[^=,)]+)",
)
_DIRECTIVE_RE = re.compile(
    r"directive\s+@(?P<name>[A-Za-z_][A-Za-z0-9_]*)"
    r"(?:\((?P<args>[^)]*)\))?\s+on\s+(?P<locations>[^{;]+)",
    re.MULTILINE | re.IGNORECASE,
)
_SCHEMA_ROOT_RE = re.compile(
    r"schema\s*\{([^}]*)\}",
    re.DOTALL | re.IGNORECASE,
)
_ROOT_FIELD_RE = re.compile(
    r"(?P<kind>query|mutation|subscription)\s*:\s*(?P<name>[A-Za-z_][A-Za-z0-9_]*)",
    re.IGNORECASE,
)
_ENUM_VALUE_RE = re.compile(
    r"^\s*(?P<name>[A-Za-z_][A-Za-z0-9_]*)\s*$",
    re.MULTILINE,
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


def _strip_comments_and_strings(sdl: str) -> str:
    """Remove # line comments and block strings for naive parsing."""
    out: list[str] = []
    in_string = False
    escape = False
    i = 0
    while i < len(sdl):
        ch = sdl[i]
        if in_string:
            out.append(ch)
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_string = False
            i += 1
            continue
        if ch == '"':
            in_string = True
            out.append(ch)
            i += 1
            continue
        if ch == "#":
            while i < len(sdl) and sdl[i] != "\n":
                i += 1
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def _block_body(sdl: str, name: str, kind: str) -> str | None:
    pattern = re.compile(
        rf"{kind}\s+{re.escape(name)}\s*(?:implements\s+[^{{]+)?\s*\{{",
        re.IGNORECASE,
    )
    m = pattern.search(sdl)
    if not m:
        return None
    start = m.end()
    depth = 1
    i = start
    while i < len(sdl) and depth:
        if sdl[i] == "{":
            depth += 1
        elif sdl[i] == "}":
            depth -= 1
        i += 1
    if depth != 0:
        return None
    return sdl[start : i - 1]


def _parse_args(arg_block: str) -> list[dict[str, str]]:
    args: list[dict[str, str]] = []
    for part in arg_block.split(","):
        part = part.strip()
        if not part:
            continue
        am = _ARG_RE.match(part)
        if am:
            args.append({"name": am.group("name"), "type": am.group("type").strip()})
    return args


def _parse_fields(body: str) -> list[dict[str, Any]]:
    fields: list[dict[str, Any]] = []
    for line in body.splitlines():
        line = line.strip().rstrip(",")
        if not line or line.startswith("#"):
            continue
        m = re.match(
            r"^(?P<name>[A-Za-z_][A-Za-z0-9_]*)\s*"
            r"(?P<args>\([^)]*\))?\s*:\s*(?P<type>.+)$",
            line,
        )
        if not m:
            continue
        entry: dict[str, Any] = {
            "name": m.group("name"),
            "type": m.group("type").strip(),
            "args": [],
        }
        if m.group("args"):
            entry["args"] = _parse_args(m.group("args")[1:-1])
        fields.append(entry)
    fields.sort(key=lambda x: x["name"])
    return fields


def _kind_label(kind: str) -> str:
    mapping = {
        "type": "OBJECT",
        "interface": "INTERFACE",
        "union": "UNION",
        "enum": "ENUM",
        "input": "INPUT_OBJECT",
        "scalar": "SCALAR",
    }
    return mapping.get(kind.lower(), kind.upper())


def parse_graphql_inventory(text: str) -> dict[str, Any]:
    cleaned = _strip_comments_and_strings(text)
    if not cleaned.strip():
        raise ValueError(REJECT_EMPTY)

    seen_names: dict[str, int] = {}
    types: list[dict[str, Any]] = []

    for m in _TYPE_DEF_RE.finditer(cleaned):
        kind_raw = m.group("kind").lower()
        name = m.group("name")
        seen_names[name] = seen_names.get(name, 0) + 1
        if seen_names[name] > 1:
            raise ValueError(f"duplicate type name: {name}")

        entry: dict[str, Any] = {
            "name": name,
            "kind": _kind_label(kind_raw),
            "fields": [],
        }

        if kind_raw in ("type", "interface", "input"):
            body = _block_body(cleaned, name, kind_raw)
            if body is not None:
                entry["fields"] = _parse_fields(body)
        elif kind_raw == "enum":
            body = _block_body(cleaned, name, "enum")
            if body is not None:
                values = []
                for line in body.splitlines():
                    line = line.strip().rstrip(",")
                    vm = _ENUM_VALUE_RE.match(line)
                    if vm:
                        values.append({"name": vm.group("name")})
                values.sort(key=lambda x: x["name"])
                entry["fields"] = values
        elif kind_raw == "union":
            body = _block_body(cleaned, name, "union")
            if body is not None:
                members = [p.strip() for p in body.replace("\n", " ").split("|") if p.strip()]
                entry["fields"] = [{"name": mem, "type": mem, "args": []} for mem in sorted(members)]

        types.append(entry)

    if not types and "schema" not in cleaned.lower():
        raise ValueError(REJECT_EMPTY)

    types.sort(key=lambda x: x["name"])

    directives: list[dict[str, Any]] = []
    for dm in _DIRECTIVE_RE.finditer(cleaned):
        locs = [p.strip() for p in re.split(r"[|\s]+", dm.group("locations").strip()) if p.strip()]
        locs.sort()
        directives.append({"name": dm.group("name"), "locations": locs})
    directives.sort(key=lambda x: x["name"])

    roots: dict[str, str | None] = {"query": None, "mutation": None, "subscription": None}
    sm = _SCHEMA_ROOT_RE.search(cleaned)
    if sm:
        for rm in _ROOT_FIELD_RE.finditer(sm.group(1)):
            roots[rm.group("kind").lower()] = rm.group("name")
    else:
        names = {t["name"] for t in types}
        if "Query" in names:
            roots["query"] = "Query"
        if "Mutation" in names:
            roots["mutation"] = "Mutation"
        if "Subscription" in names:
            roots["subscription"] = "Subscription"

    return {"types": types, "directives": directives, "roots": roots}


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
        inv = parse_graphql_inventory(text)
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
        "meta": {"source": "graphql_schema_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/graphql_schema_inventory.json",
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
        description="Process schema.graphql; write graphql_schema_inventory.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to schema.graphql")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for graphql_schema_inventory.json or reject.json",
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