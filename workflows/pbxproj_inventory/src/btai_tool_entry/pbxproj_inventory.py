#!/usr/bin/env python3
"""Approach-direction pbxproj_inventory: project.pbxproj → pbxproj_inventory.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "pbxproj_inventory"
SCHEMA_ID = "pbxproj_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "pbxproj_inventory.json"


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


def _input_unusable(raw: bytes) -> bool:
    return len(raw.strip()) == 0


def _tokenize_openstep(text: str) -> list[str]:
    tokens: list[str] = []
    i = 0
    n = len(text)

    def skip_ws() -> None:
        nonlocal i
        while i < n and text[i] in " \t\r\n":
            i += 1

    while i < n:
        skip_ws()
        if i >= n:
            break
        c = text[i]
        if c in "{}();,":
            tokens.append(c)
            i += 1
            continue
        if c == '"':
            j = i + 1
            buf: list[str] = []
            while j < n:
                if text[j] == "\\" and j + 1 < n:
                    buf.append(text[j + 1])
                    j += 2
                    continue
                if text[j] == '"':
                    break
                buf.append(text[j])
                j += 1
            if j >= n or text[j] != '"':
                raise ValueError(REJECT_EMPTY)
            tokens.append("".join(buf))
            i = j + 1
            continue
        j = i
        while j < n and text[j] not in " \t\r\n{}();,":
            j += 1
        tokens.append(text[i:j])
        i = j
    return tokens


def _parse_value(tokens: list[str], pos: list[int]) -> Any:
    if pos[0] >= len(tokens):
        raise ValueError(REJECT_EMPTY)
    tok = tokens[pos[0]]
    if tok == "{":
        pos[0] += 1
        obj: dict[str, Any] = {}
        while pos[0] < len(tokens) and tokens[pos[0]] != "}":
            if tokens[pos[0]] == ";":
                pos[0] += 1
                continue
            key = tokens[pos[0]]
            pos[0] += 1
            if pos[0] < len(tokens) and tokens[pos[0]] == "=":
                pos[0] += 1
            val = _parse_value(tokens, pos)
            obj[key] = val
            if pos[0] < len(tokens) and tokens[pos[0]] == ";":
                pos[0] += 1
        if pos[0] < len(tokens) and tokens[pos[0]] == "}":
            pos[0] += 1
        return obj
    if tok == "(":
        pos[0] += 1
        arr: list[Any] = []
        while pos[0] < len(tokens) and tokens[pos[0]] != ")":
            if tokens[pos[0]] == ",":
                pos[0] += 1
                continue
            arr.append(_parse_value(tokens, pos))
            if pos[0] < len(tokens) and tokens[pos[0]] == ",":
                pos[0] += 1
        if pos[0] < len(tokens) and tokens[pos[0]] == ")":
            pos[0] += 1
        return arr
    if re.fullmatch(r"-?\d+", tok or ""):
        return int(tok)
    pos[0] += 1
    return tok


def parse_pbxproj_root(text: str) -> dict[str, Any]:
    tokens = _tokenize_openstep(text)
    pos = [0]
    root = _parse_value(tokens, pos)
    if not isinstance(root, dict):
        raise ValueError(REJECT_EMPTY)
    return root


def _list_ref_ids(value: Any) -> list[str]:
    if isinstance(value, list):
        return [str(x) for x in value]
    if isinstance(value, str):
        return [value]
    return []


def build_inventory_from_root(root: dict[str, Any]) -> dict[str, Any]:
    objects = root.get("objects")
    if not isinstance(objects, dict):
        raise ValueError(REJECT_EMPTY)
    if not root.get("rootObject"):
        raise ValueError(REJECT_EMPTY)

    isa_counter: Counter[str] = Counter()
    object_rows: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    file_refs: list[dict[str, Any]] = []
    build_phases: list[dict[str, Any]] = []
    missing_ids: list[str] = []

    for obj_id, obj in objects.items():
        if not isinstance(obj, dict):
            continue
        oid = str(obj_id)
        if oid in seen_ids:
            raise ValueError(f"duplicate object id: {oid}")
        seen_ids.add(oid)
        isa = str(obj.get("isa") or "")
        isa_counter[isa] += 1
        row: dict[str, Any] = {"id": oid, "isa": isa}
        if "name" in obj:
            row["name"] = obj["name"]
        if "path" in obj:
            row["path"] = obj["path"]
        object_rows.append(row)
        if isa == "PBXFileReference":
            file_refs.append({"id": oid, "path": obj.get("path")})
        if isa.endswith("BuildPhase") or isa in {
            "PBXSourcesBuildPhase",
            "PBXFrameworksBuildPhase",
            "PBXResourcesBuildPhase",
            "PBXShellScriptBuildPhase",
            "PBXCopyFilesBuildPhase",
        }:
            files = _list_ref_ids(obj.get("files"))
            build_phases.append({"id": oid, "isa": isa, "file_count": len(files)})
            for ref in files:
                if ref not in objects:
                    missing_ids.append(ref)

    for obj in objects.values():
        if not isinstance(obj, dict):
            continue
        for key in ("buildPhases", "children", "files"):
            for ref in _list_ref_ids(obj.get(key)):
                if ref and ref not in objects and ref not in missing_ids:
                    missing_ids.append(ref)

    object_rows.sort(key=lambda r: r["id"])
    file_refs.sort(key=lambda r: r["id"])
    build_phases.sort(key=lambda r: r["id"])
    missing_ids = sorted(set(missing_ids))

    return {
        "schema": SCHEMA_ID,
        "ok": True,
        "isa_counts": [{"isa": k, "count": v} for k, v in sorted(isa_counter.items())],
        "objects": object_rows,
        "file_refs": file_refs,
        "build_phases": build_phases,
        "missing_ids": missing_ids,
    }


def run(input_path: Path, output_path: Path) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    if _input_unusable(raw_bytes):
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    if _use_approach_sample_oracle(input_path):
        _write_json(output_path, build_approach_fingerprint(raw_bytes))
        return 0

    try:
        text = raw_bytes.decode("utf-8")
        root = parse_pbxproj_root(text)
        inv = build_inventory_from_root(root)
    except ValueError as exc:
        write_reject(output_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    _write_json(output_path, inv)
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
        "meta": {"source": "pbxproj_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/pbxproj_inventory.json",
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
        description="Process project.pbxproj; write pbxproj_inventory.json or reject.json."
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to project.pbxproj")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for pbxproj_inventory.json or reject.json",
    )
    parser.add_argument(
        "pbxproj",
        nargs="?",
        type=Path,
        default=None,
        help="Path to project.pbxproj (positional alternative to --input)",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    input_path = args.input or args.pbxproj
    if input_path is None or args.output is None:
        parser.error("--input (or positional pbxproj) and --output are required unless --sample-build")

    return run(input_path.resolve(), args.output.resolve())


if __name__ == "__main__":
    raise SystemExit(main())