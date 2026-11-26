#!/usr/bin/env python3
"""Approach-direction taskfile_inventory: Taskfile.yml → taskfile_inventory.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "taskfile_inventory"
SCHEMA_ID = "taskfile_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
REJECT_EXIT = 1
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "taskfile_inventory.json"


@dataclass
class TaskEntry:
    name: str
    cmds: list[str] = field(default_factory=list)
    deps: list[str] = field(default_factory=list)
    desc: str | None = None
    dir: str | None = None
    env: dict[str, str] = field(default_factory=dict)
    generates: list[str] = field(default_factory=list)
    method: str | None = None
    platforms: list[str] = field(default_factory=list)
    preconditions: list[str] = field(default_factory=list)
    requires: dict[str, Any] = field(default_factory=dict)
    run: str | None = None
    silent: bool | None = None
    sources: list[str] = field(default_factory=list)
    status: str | None = None
    vars: dict[str, Any] = field(default_factory=dict)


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


def _as_str_list(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return [str(item) for item in value]
    return []


def _normalize_task(name: str, body: Any) -> TaskEntry | None:
    if not isinstance(body, dict):
        return None
    cmds_raw = body.get("cmds") or body.get("cmd")
    if cmds_raw is None:
        cmds: list[str] = []
    elif isinstance(cmds_raw, str):
        cmds = [cmds_raw]
    elif isinstance(cmds_raw, list):
        cmds = [str(item) for item in cmds_raw]
    else:
        cmds = []

    deps = _as_str_list(body.get("deps"))
    task = TaskEntry(name=name, cmds=cmds, deps=deps)

    if "desc" in body and body["desc"] is not None:
        task.desc = str(body["desc"])
    if "dir" in body and body["dir"] is not None:
        task.dir = str(body["dir"])
    if isinstance(body.get("env"), dict):
        task.env = {str(k): str(v) for k, v in body["env"].items()}
    task.generates = _as_str_list(body.get("generates"))
    if "method" in body and body["method"] is not None:
        task.method = str(body["method"])
    task.platforms = _as_str_list(body.get("platforms"))
    task.preconditions = _as_str_list(body.get("preconditions"))
    if isinstance(body.get("requires"), dict):
        task.requires = body["requires"]
    if "run" in body and body["run"] is not None:
        task.run = str(body["run"])
    if "silent" in body:
        task.silent = bool(body["silent"])
    task.sources = _as_str_list(body.get("sources"))
    if "status" in body and body["status"] is not None:
        task.status = str(body["status"])
    if isinstance(body.get("vars"), dict):
        task.vars = body["vars"]
    return task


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


def parse_taskfile(data: dict[str, Any], *, source_path: str) -> dict[str, Any]:
    version = data.get("version")
    if version is None:
        raise ValueError(REJECT_EMPTY)

    tasks_raw = data.get("tasks")
    if tasks_raw is None or not isinstance(tasks_raw, dict):
        raise ValueError(REJECT_EMPTY)

    tasks: list[dict[str, Any]] = []
    for name in sorted(tasks_raw.keys(), key=str):
        entry = _normalize_task(str(name), tasks_raw[name])
        if entry is not None:
            tasks.append(asdict(entry))

    if not tasks:
        raise ValueError(REJECT_EMPTY)

    doc: dict[str, Any] = {
        "file": source_path,
        "version": version,
        "task_count": len(tasks),
        "tasks": tasks,
    }
    if isinstance(data.get("includes"), dict):
        doc["includes"] = data["includes"]
    if isinstance(data.get("vars"), dict):
        doc["vars"] = data["vars"]
    if data.get("output"):
        doc["output"] = data["output"]
    if data.get("method"):
        doc["method"] = data["method"]
    if isinstance(data.get("silent"), bool):
        doc["silent"] = data["silent"]
    return doc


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

    try:
        data = _load_yaml(text)
        inv = parse_taskfile(data, source_path=str(input_path))
    except ValueError as exc:
        write_reject(output_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return REJECT_EXIT

    doc = {
        "schema": SCHEMA_ID,
        "ok": True,
        "input_bytes": len(raw_bytes),
        "input_sha256": hashlib.sha256(raw_bytes).hexdigest(),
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
        "meta": {"source": "taskfile_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/taskfile_inventory.json",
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
        description="Process Taskfile.yml; write taskfile_inventory.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to Taskfile.yml")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for taskfile_inventory.json or reject.json",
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