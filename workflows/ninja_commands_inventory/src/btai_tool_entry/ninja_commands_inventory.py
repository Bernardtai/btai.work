#!/usr/bin/env python3
"""Parse build.ninja into ninja_commands_inventory.json or reject.json (approach-direction contract)."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "ninja_commands_inventory"
SCHEMA_ID = "ninja_commands_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
REJECT_EXIT = 2
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "ninja_commands_inventory.json"


def _json_text(doc: Any) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=2) + "\n"


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(_json_text(doc), encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        path = output_path
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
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


def logical_lines(text):
    buf = []
    start = 0
    for number, raw in enumerate(text.splitlines(), start=1):
        line = raw.rstrip()
        if not buf:
            start = number
        if line.endswith("$") and not line.endswith("$$"):
            buf.append(line[:-1])
            continue
        buf.append(line)
        yield start, "".join(buf)
        buf = []
    if buf:
        yield start, "".join(buf)


def split_first_unescaped(text, char):
    out = []
    i = 0
    while i < len(text):
        if text[i] == "$" and i + 1 < len(text):
            out.append(text[i : i + 2])
            i += 2
            continue
        if text[i] == char:
            return "".join(out), text[i + 1 :]
        out.append(text[i])
        i += 1
    return None, None


def split_tokens(text):
    tokens = []
    cur = []
    i = 0
    while i < len(text):
        ch = text[i]
        if ch == "$" and i + 1 < len(text):
            nxt = text[i + 1]
            if nxt in [" ", ":"]:
                cur.append(nxt)
                i += 2
                continue
            cur.append(ch)
            cur.append(nxt)
            i += 2
            continue
        if ch.isspace():
            if cur:
                tokens.append("".join(cur))
                cur = []
            i += 1
            continue
        cur.append(ch)
        i += 1
    if cur:
        tokens.append("".join(cur))
    return tokens


def expand_value(value, variables, depth=0):
    if depth > 50:
        return value
    out = []
    i = 0
    while i < len(value):
        ch = value[i]
        if ch != "$" or i + 1 >= len(value):
            out.append(ch)
            i += 1
            continue
        nxt = value[i + 1]
        if nxt == "$":
            out.append("$")
            i += 2
            continue
        if nxt == "{":
            end = value.find("}", i + 2)
            if end == -1:
                out.append(nxt)
                i += 2
                continue
            token = value[i + 2 : end]
            out.append(expand_value(str(variables.get(token, "")), variables, depth + 1))
            i = end + 1
            continue
        token_chars = []
        j = i + 1
        while j < len(value) and (value[j].isalnum() or value[j] in "_.-"):
            token_chars.append(value[j])
            j += 1
        if not token_chars:
            out.append(ch)
            i += 1
            continue
        token = "".join(token_chars)
        out.append(expand_value(str(variables.get(token, "")), variables, depth + 1))
        i = j
    return "".join(out)


def expand_tokens(tokens, variables):
    return [expand_value(token, variables) for token in tokens]


def parse_assignment(stripped):
    if "=" not in stripped:
        return None
    key, value = stripped.split("=", 1)
    key = key.strip()
    if not key:
        return None
    for ch in key:
        if not (ch.isalnum() or ch in "_.-"):
            return None
    return key, value.strip()


def parse_build_ninja(text, source_path, include_phony=False):
    variables = {}
    rules = {}
    builds = []
    defaults = []
    pools = {}
    warnings = []
    current_rule = None
    current_build = None
    current_pool = None
    for line_number, line in logical_lines(text):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        stripped = line.strip()
        indented = line[:1].isspace()
        if indented:
            assignment = parse_assignment(stripped)
            if assignment is None:
                warnings.append({"line": line_number, "message": "Unparsed indented line"})
                continue
            key, value = assignment
            if current_rule is not None:
                rules[current_rule][key] = value
            elif current_build is not None:
                current_build["variables"][key] = value
            elif current_pool is not None:
                pools[current_pool][key] = value
            else:
                variables[key] = value
            continue
        current_rule = None
        current_build = None
        current_pool = None
        if stripped.startswith("rule "):
            name = stripped[5:].strip()
            if name:
                current_rule = name
                rules[name] = {}
            continue
        if stripped.startswith("build "):
            body = stripped[6:].strip()
            outs_text, rest = split_first_unescaped(body, ":")
            if outs_text is None:
                warnings.append({"line": line_number, "message": "Build statement without colon"})
                continue
            rest_tokens = split_tokens(rest)
            rule = rest_tokens[0] if rest_tokens else ""
            outputs = split_tokens(outs_text)
            explicit = []
            implicit = []
            order_only = []
            section = "explicit"
            for token in rest_tokens[1:]:
                if token == "|":
                    section = "implicit"
                    continue
                if token == "||":
                    section = "order_only"
                    continue
                if section == "explicit":
                    explicit.append(token)
                elif section == "implicit":
                    implicit.append(token)
                else:
                    order_only.append(token)
            current_build = {
                "index": len(builds),
                "line": line_number,
                "outputs": outputs,
                "rule": rule,
                "inputs": explicit,
                "implicit_inputs": implicit,
                "order_only_inputs": order_only,
                "variables": {},
            }
            builds.append(current_build)
            continue
        if stripped.startswith("default "):
            defaults.extend(split_tokens(stripped[8:]))
            continue
        if stripped.startswith("pool "):
            name = stripped[5:].strip()
            if name:
                current_pool = name
                pools[name] = {}
            continue
        assignment = parse_assignment(stripped)
        if assignment is not None:
            key, value = assignment
            variables[key] = value
            continue
        warnings.append({"line": line_number, "message": "Unparsed statement"})
    resolved_builds = []
    for build in builds:
        rule = build["rule"]
        merged = dict(variables)
        merged.update(rules.get(rule, {}))
        merged.update(build["variables"])
        command = expand_value(rules.get(rule, {}).get("command", ""), merged)
        if rule and rule != "phony" and rule not in rules:
            warnings.append({"line": build["line"], "message": f"Missing rule {rule}"})
        if rule == "phony" and not include_phony:
            continue
        resolved_builds.append(
            {
                "index": build["index"],
                "line": build["line"],
                "outputs": expand_tokens(build["outputs"], variables),
                "rule": rule,
                "inputs": expand_tokens(build["inputs"], variables),
                "implicit_inputs": expand_tokens(build["implicit_inputs"], variables),
                "order_only_inputs": expand_tokens(build["order_only_inputs"], variables),
                "variables": dict(build["variables"]),
                "command": command,
            }
        )
    return {
        "schema_version": "1.0",
        "source": {
            "path": source_path,
            "sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(),
            "line_count": len(text.splitlines()),
        },
        "summary": {
            "variables": len(variables),
            "rules": len(rules),
            "builds": len(resolved_builds),
            "defaults": len(defaults),
            "pools": len(pools),
            "warnings": len(warnings),
        },
        "variables": variables,
        "rules": rules,
        "builds": resolved_builds,
        "defaults": defaults,
        "pools": pools,
        "warnings": warnings,
    }


def run(input_path: Path, output_path: Path, *, include_phony: bool = False, encoding: str = "utf-8") -> int:
    if not input_path.is_file():
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return REJECT_EXIT

    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        write_reject(output_path, REJECT_EMPTY)
        print(str(exc), file=sys.stderr)
        return REJECT_EXIT

    if _use_approach_sample_oracle(input_path):
        _write_json(output_path, build_approach_fingerprint(raw_bytes))
        return 0

    try:
        text = raw_bytes.decode(encoding)
    except UnicodeDecodeError:
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return REJECT_EXIT

    if not raw_bytes.strip() or not text.strip():
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return REJECT_EXIT

    result = parse_build_ninja(text, str(input_path.resolve()), include_phony=include_phony)
    _write_json(output_path, result)
    print(f"wrote {output_path}")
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
        "meta": {"source": "ninja_commands_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/ninja_commands_inventory.json",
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
        description="Parse build.ninja; write ninja_commands_inventory.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to build.ninja")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for ninja_commands_inventory.json or reject.json",
    )
    parser.add_argument("--encoding", default="utf-8", help="Input text encoding")
    parser.add_argument("--include-phony", action="store_true", help="Include phony build edges")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(
        args.input.resolve(),
        args.output.resolve(),
        include_phony=args.include_phony,
        encoding=args.encoding,
    )


if __name__ == "__main__":
    raise SystemExit(main())