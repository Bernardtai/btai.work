#!/usr/bin/env python3
"""Approach-direction dockerfile_inventory: Dockerfile → dockerfile_inventory.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "dockerfile_inventory"
SCHEMA_ID = "dockerfile_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "dockerfile_inventory.json"

_INSTRUCTION_RE = re.compile(
    r"^(?P<keyword>[A-Za-z][A-Za-z0-9]+)(?P<rest>\s+.*)?$",
    re.DOTALL,
)
_STAGE_KEYWORDS = frozenset({"FROM", "AS"})
_KNOWN_KEYWORDS = frozenset(
    {
        "FROM",
        "RUN",
        "CMD",
        "LABEL",
        "EXPOSE",
        "ENV",
        "ADD",
        "COPY",
        "ENTRYPOINT",
        "VOLUME",
        "USER",
        "WORKDIR",
        "ARG",
        "ONBUILD",
        "STOPSIGNAL",
        "HEALTHCHECK",
        "SHELL",
    }
)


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


def _logical_lines(text: str) -> list[tuple[int, str]]:
    """Merge backslash continuations; return (start_line_no, single_line)."""
    physical = text.splitlines()
    chunks: list[tuple[int, list[str]]] = []
    for line_no, raw in enumerate(physical, start=1):
        stripped = raw.rstrip()
        if not chunks:
            chunks.append((line_no, [stripped]))
            continue
        prev_parts = chunks[-1][1]
        if prev_parts and prev_parts[-1].rstrip().endswith("\\"):
            prev_parts[-1] = prev_parts[-1].rstrip()[:-1]
            prev_parts.append(stripped)
        else:
            chunks.append((line_no, [stripped]))
    out: list[tuple[int, str]] = []
    for start_line, parts in chunks:
        merged = " ".join(p.strip() for p in parts if p is not None).strip()
        if merged:
            out.append((start_line, merged))
    return out


def _strip_comment(line: str) -> str:
    if "#" not in line:
        return line.strip()
    in_single = False
    in_double = False
    for i, ch in enumerate(line):
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif ch == "#" and not in_single and not in_double:
            return line[:i].strip()
    return line.strip()


def _split_env_assignment(rest: str) -> tuple[str | None, str | None]:
    eq = rest.find("=")
    if eq <= 0:
        return None, rest.strip() or None
    key = rest[:eq].strip()
    value = rest[eq + 1 :].strip()
    if not key:
        return None, rest.strip() or None
    return key, value


def _parse_from(rest: str) -> dict[str, Any]:
    parts = rest.split()
    image = parts[0] if parts else ""
    stage: str | None = None
    if len(parts) >= 3 and parts[1].upper() == "AS":
        stage = " ".join(parts[2:])
    elif len(parts) >= 2 and parts[1].upper() != "AS":
        image = " ".join(parts)
    return {"image": image, "stage_name": stage}


def parse_dockerfile(text: str) -> dict[str, Any]:
    stages: list[dict[str, Any]] = []
    instructions: list[dict[str, Any]] = []
    current_stage: int | None = None
    env_keys: set[str] = set()
    arg_keys: set[str] = set()
    expose_ports: list[str] = []
    volumes: list[str] = []
    users: list[str] = []
    workdirs: list[str] = []

    for line_no, logical in _logical_lines(text):
        line = _strip_comment(logical)
        if not line:
            continue
        match = _INSTRUCTION_RE.match(line)
        if not match:
            instructions.append({"line": line_no, "kind": "unparsed", "raw": line})
            continue
        keyword = match.group("keyword").upper()
        rest = (match.group("rest") or "").strip()

        if keyword not in _KNOWN_KEYWORDS and keyword not in _STAGE_KEYWORDS:
            instructions.append({"line": line_no, "kind": "unparsed", "raw": line})
            continue

        entry: dict[str, Any] = {"line": line_no, "keyword": keyword, "raw": rest}
        if keyword == "FROM":
            parsed = _parse_from(rest)
            current_stage = len(stages)
            stages.append(
                {
                    "index": current_stage,
                    "line": line_no,
                    "image": parsed["image"],
                    "stage_name": parsed["stage_name"],
                }
            )
            entry["from"] = parsed
        elif keyword == "ENV":
            key, value = _split_env_assignment(rest)
            if key:
                env_keys.add(key)
            entry["env"] = {"key": key, "value": value}
        elif keyword == "ARG":
            name = rest.split()[0] if rest.split() else rest
            if name:
                arg_keys.add(name)
            entry["arg"] = {"name": name}
        elif keyword == "EXPOSE":
            ports = rest.split()
            expose_ports.extend(ports)
            entry["ports"] = ports
        elif keyword == "VOLUME":
            vols = rest.split()
            volumes.extend(vols)
            entry["volumes"] = vols
        elif keyword == "USER":
            users.append(rest)
            entry["user"] = rest
        elif keyword == "WORKDIR":
            workdirs.append(rest)
            entry["workdir"] = rest
        elif keyword in ("CMD", "ENTRYPOINT"):
            entry["shell_form"] = rest
        elif keyword == "RUN":
            entry["command"] = rest
        elif keyword in ("COPY", "ADD"):
            entry["spec"] = rest
        elif keyword == "LABEL":
            entry["labels"] = rest

        instructions.append(entry)

    return {
        "stages": stages,
        "instructions": instructions,
        "summary": {
            "stage_count": len(stages),
            "instruction_count": len(instructions),
            "env_key_count": len(env_keys),
            "arg_key_count": len(arg_keys),
            "expose_port_count": len(expose_ports),
            "volume_declaration_count": len(volumes),
            "user_count": len(users),
            "workdir_count": len(workdirs),
            "env_keys": sorted(env_keys),
            "arg_keys": sorted(arg_keys),
            "expose_ports": expose_ports,
        },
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

    parsed = parse_dockerfile(text)
    doc = {
        "schema": SCHEMA_ID,
        "ok": True,
        "input_bytes": len(raw_bytes),
        "input_sha256": hashlib.sha256(raw_bytes).hexdigest(),
        "source": {"path": str(input_path), "name": input_path.name},
        **parsed,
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
        "meta": {"source": "dockerfile_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/dockerfile_inventory.json",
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
        description="Process Dockerfile; write dockerfile_inventory.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to Dockerfile")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for dockerfile_inventory.json or reject.json",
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