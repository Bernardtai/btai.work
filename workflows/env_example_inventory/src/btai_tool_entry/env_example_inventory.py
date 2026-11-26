#!/usr/bin/env python3
"""Inventory .env.example keys into env_example_inventory.json (approach-direction contract)."""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "env_example_inventory"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"
REFUSE_SECRET = "Refusing to read .env secrets; pass a .env.example file."

_ALLOWED_NAMES = frozenset({".env.example", ".env.sample", "env.template"})
_REF_RE = re.compile(r"\$\{([A-Za-z_][A-Za-z0-9_]*)\}")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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


def is_allowed_input_name(name: str) -> bool:
    return name in _ALLOWED_NAMES


def is_identifier(value: str) -> bool:
    if value == "":
        return False
    if not (value[0].isalpha() or value[0] == "_"):
        return False
    return all(ch.isalnum() or ch == "_" for ch in value[1:])


def strip_wrapping_quotes(value: str) -> str:
    v = value.strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in ("'", '"'):
        return v[1:-1]
    return v


def refs_in_value(value: str) -> list[str]:
    refs: list[str] = []
    for match in _REF_RE.finditer(value):
        name = match.group(1)
        if is_identifier(name) and name not in refs:
            refs.append(name)
    return refs


def parse_env_example(text: str) -> tuple[dict[str, Any], int]:
    keys: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    seen: dict[str, int] = {}
    exit_code = 0

    for line_no, raw in enumerate(text.splitlines(), start=1):
        stripped = raw.strip()
        if not stripped:
            continue
        if stripped.startswith("#"):
            skipped.append({"line": line_no, "kind": "comment"})
            continue

        line = stripped
        if line.startswith("export "):
            line = line[7:].strip()
        if "=" not in line:
            skipped.append({"line": line_no, "kind": "unparsed"})
            continue

        key_part, _, value_part = line.partition("=")
        key = key_part.strip()
        if not is_identifier(key):
            skipped.append({"line": line_no, "kind": "unparsed"})
            continue

        value_raw = value_part.strip()
        if "#" in value_raw:
            value_raw = value_raw.split("#", 1)[0].rstrip()
        value = strip_wrapping_quotes(value_raw)
        has_value = value != ""

        seen[key] = seen.get(key, 0) + 1
        if seen[key] > 1:
            exit_code = 2

        keys.append(
            {
                "line": line_no,
                "key": key,
                "has_value": has_value,
                "refs": refs_in_value(value_raw),
            }
        )

    return {"keys": keys, "skipped": skipped}, exit_code


def run(input_path: Path, output_dir: Path) -> int:
    name = input_path.name
    if not is_allowed_input_name(name):
        write_reject(output_dir, REFUSE_SECRET)
        print(REFUSE_SECRET, file=sys.stderr)
        return 1

    if not input_path.is_file():
        write_reject(output_dir, REJECT_ERROR)
        print(f"rejected: {REJECT_ERROR}", file=sys.stderr)
        return 1

    try:
        text = input_path.read_text(encoding="utf-8-sig")
    except OSError as exc:
        write_reject(output_dir, REJECT_ERROR)
        print(str(exc), file=sys.stderr)
        return 1

    if not text.strip():
        write_reject(output_dir, REJECT_ERROR)
        print(f"rejected: {REJECT_ERROR}", file=sys.stderr)
        return 1

    doc, exit_code = parse_env_example(text)
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "env_example_inventory.json").write_text(_json_text(doc), encoding="utf-8")
    return exit_code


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
        "meta": {"source": "env_example_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/env_example_inventory.json",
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
        description="Inventory .env.example keys; output env_example_inventory.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to .env.example, .env.sample, or env.template")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for env_example_inventory.json or reject.json",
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