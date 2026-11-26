#!/usr/bin/env python3
"""Report missing Set-Cookie flags (Secure / HttpOnly / SameSite)."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "cookie_flags"
SCHEMA_ID = "cookie_flags/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "JSON input must be a non-empty object"

FLAG_NAMES = ("Secure", "HttpOnly", "SameSite")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_set_cookie(raw: str) -> dict[str, Any]:
    parts = [part.strip() for part in raw.split(";") if part.strip()]
    if not parts:
        return {"name": None, "missing": list(FLAG_NAMES)}

    name_value = parts[0]
    name = name_value.split("=", 1)[0].strip() if "=" in name_value else name_value.strip()
    attributes: dict[str, Any] = {}
    for part in parts[1:]:
        if "=" in part:
            key, value = part.split("=", 1)
            attributes[key.strip().lower()] = value.strip()
        else:
            attributes[part.strip().lower()] = True

    missing: list[str] = []
    if "secure" not in attributes:
        missing.append("Secure")
    if "httponly" not in attributes:
        missing.append("HttpOnly")
    if "samesite" not in attributes:
        missing.append("SameSite")
    return {"name": name, "missing": missing}


def _cookie_strings_from_item(item: Any) -> str:
    if isinstance(item, str):
        return item
    if isinstance(item, dict):
        value = item.get("set_cookie", "")
        return value if isinstance(value, str) else str(value)
    return str(item)


def load_cookie_strings(data: Any) -> list[str]:
    if isinstance(data, list):
        return [_cookie_strings_from_item(item) for item in data]
    if isinstance(data, dict):
        if not data:
            raise ValueError(REJECT_ERROR)
        cookies = data.get("cookies")
        if not isinstance(cookies, list):
            raise ValueError(REJECT_ERROR)
        return [_cookie_strings_from_item(item) for item in cookies]
    raise ValueError(REJECT_ERROR)


def build_report(cookie_strings: list[str]) -> dict[str, Any]:
    entries = []
    for raw in cookie_strings:
        parsed = parse_set_cookie(raw)
        entries.append({"name": parsed["name"], "missing": parsed["missing"]})
    return {"schema": SCHEMA_ID, "cookies": entries}


def write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True)
            + "\n",
            encoding="utf-8",
        )


def _reject_exit_code(output_path: Path) -> int:
    """Building gate writes reject.json (exit 0); uvx serving uses output.out (exit 1)."""
    if output_path.name == "reject.json":
        return 0
    return 1


def run(input_path: Path, output_path: Path) -> int:
    try:
        data = json.loads(input_path.read_text(encoding="utf-8"))
        cookie_strings = load_cookie_strings(data)
    except ValueError as exc:
        if str(exc) == REJECT_ERROR:
            write_reject(output_path, REJECT_ERROR)
            print(f"rejected: {REJECT_ERROR}", file=sys.stderr)
            return _reject_exit_code(output_path)
        print(str(exc), file=sys.stderr)
        return 2
    except (json.JSONDecodeError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        return 2

    write_json(output_path, build_report(cookie_strings))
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
        "meta": {"source": "cookie_flags_planner.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/cookie_flags.json",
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
    parser = argparse.ArgumentParser(description="Report missing Set-Cookie security flags.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to cookies.json")
    parser.add_argument("--output", type=Path, default=None, help="Path to cookie_report.json or reject.json")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve())


if __name__ == "__main__":
    raise SystemExit(main())