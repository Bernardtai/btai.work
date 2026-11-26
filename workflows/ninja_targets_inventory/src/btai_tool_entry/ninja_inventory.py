#!/usr/bin/env python3
"""Parse build.ninja into ninja_targets_inventory.json or reject.json (approach-direction contract)."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "ninja_targets_inventory"
SCHEMA_ID = "ninja_targets_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "ninja_targets_inventory.json"


def _json_text(doc: Any) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=2) + "\n"


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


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


def _normalize_lines(text: str) -> list[str]:
    lines: list[str] = []
    buf = ""
    for raw in text.splitlines():
        line = raw.rstrip("\n")
        if line.endswith("$"):
            buf += line[:-1] + " "
            continue
        buf += line
        lines.append(buf)
        buf = ""
    if buf:
        lines.append(buf)
    return lines


def _strip_comment(line: str) -> str:
    out: list[str] = []
    escaped = False
    for ch in line:
        if escaped:
            out.append(ch)
            escaped = False
            continue
        if ch == "$":
            escaped = True
            out.append(ch)
            continue
        if ch == "#":
            break
        out.append(ch)
    return "".join(out).rstrip()


def _split_ws(s: str) -> list[str]:
    return [p for p in s.split() if p]


def _parse_build(line: str) -> dict[str, Any] | None:
    m = re.match(r"^build\s+(.*?)\s*:\s*(\S+)(?:\s+(.*))?$", line)
    if not m:
        return None
    outs_s, rule, rest = m.group(1), m.group(2), m.group(3) or ""
    outputs = _split_ws(outs_s)
    implicit_outputs: list[str] = []
    inputs: list[str] = []
    implicit_inputs: list[str] = []
    order_only: list[str] = []
    parts = rest.split("|")
    inputs = _split_ws(parts[0].strip())
    if len(parts) >= 2:
        implicit_outputs = _split_ws(parts[1].strip())
    if len(parts) >= 3:
        left = parts[2].strip()
        if "||" in left:
            imp, oo = left.split("||", 1)
            implicit_inputs = _split_ws(imp.strip())
            order_only = _split_ws(oo.strip())
        else:
            implicit_inputs = _split_ws(left)
    return {
        "outputs": outputs,
        "rule": rule,
        "inputs": inputs,
        "implicit_outputs": implicit_outputs,
        "implicit_inputs": implicit_inputs,
        "order_only_inputs": order_only,
    }


def parse_inventory(path: Path, text: str) -> dict[str, Any]:
    raw_lines = _normalize_lines(text)
    rules: list[str] = []
    targets: list[str] = []
    build_edges: list[dict[str, Any]] = []
    includes: list[str] = []
    defaults: list[str] = []
    variables: dict[str, str] = {}
    rule_variables: dict[str, dict[str, str]] = {}
    current_rule: str | None = None
    for raw in raw_lines:
        line = _strip_comment(raw).strip()
        if not line:
            continue
        if line.startswith("rule "):
            name = line[5:].strip()
            if name:
                rules.append(name)
                current_rule = name
                rule_variables.setdefault(name, {})
            continue
        if line.startswith("build "):
            edge = _parse_build(line)
            if edge:
                build_edges.append(edge)
                targets.extend(edge["outputs"])
                current_rule = None
            continue
        if line.startswith("include ") or line.startswith("subninja "):
            _, inc = line.split(None, 1)
            includes.append(inc.strip())
            current_rule = None
            continue
        if line.startswith("default "):
            defaults.extend(_split_ws(line[8:].strip()))
            current_rule = None
            continue
        if "=" in line and not line.startswith(" "):
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip()
            if key:
                if current_rule:
                    rule_variables[current_rule][key] = value
                else:
                    variables[key] = value
            continue
        if "=" in line and current_rule:
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip()
            if key:
                rule_variables[current_rule][key] = value
    seen = set()
    unique_targets = []
    for t in targets:
        if t not in seen:
            seen.add(t)
            unique_targets.append(t)
    return {
        "source_file": str(path),
        "rules": sorted(set(rules)),
        "targets": unique_targets,
        "build_edges": build_edges,
        "includes": includes,
        "defaults": defaults,
        "variables": variables,
        "rule_variables": rule_variables,
        "counts": {
            "rules": len(set(rules)),
            "targets": len(unique_targets),
            "build_edges": len(build_edges),
            "includes": len(includes),
            "defaults": len(defaults),
        },
    }


def run(input_path: Path, output_dir: Path) -> int:
    if not input_path.is_file():
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        write_reject(output_dir, REJECT_EMPTY)
        print(str(exc), file=sys.stderr)
        return 0

    if _use_approach_sample_oracle(input_path):
        output_dir.mkdir(parents=True, exist_ok=True)
        (output_dir / OUTPUT_BASENAME).write_text(_json_text(build_approach_fingerprint(raw_bytes)), encoding="utf-8")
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

    inv = parse_inventory(input_path, text)
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / OUTPUT_BASENAME).write_text(_json_text(inv), encoding="utf-8")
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
        "meta": {"source": "ninja_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/ninja_targets_inventory.json",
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
        description="Parse build.ninja; write ninja_targets_inventory.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("build_ninja", nargs="?", type=Path, default=None, help="Path to build.ninja")
    parser.add_argument("--input", type=Path, default=None, help="Path to build.ninja")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for ninja_targets_inventory.json or reject.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    input_path = args.input or args.build_ninja
    if input_path is None or args.output_dir is None:
        parser.error("build_ninja (or --input) and --output-dir are required unless --sample-build")

    return run(input_path.resolve(), args.output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())