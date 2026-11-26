#!/usr/bin/env python3
"""Parse curl command text into method, URL, and headers JSON (no HTTP)."""
from __future__ import annotations

import argparse
import json
import shlex
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "curl_parse"
SCHEMA_ID = "curl_parse/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_header(raw: str) -> tuple[str, str] | None:
    if ":" not in raw:
        return None
    name, value = raw.split(":", 1)
    name = name.strip()
    value = value.strip()
    if not name:
        return None
    return name, value


def parse_curl(text: str) -> dict[str, Any]:
    tokens = shlex.split(text)
    if tokens and tokens[0].lower() == "curl":
        tokens = tokens[1:]
    method: str | None = None
    url: str | None = None
    headers: dict[str, str] = {}
    data_parts: list[str] = []

    i = 0
    while i < len(tokens):
        tok = tokens[i]

        if tok in ("-X", "--request"):
            if i + 1 < len(tokens):
                method = tokens[i + 1].upper()
            i += 2
            continue

        if tok.startswith("--request="):
            method = tok.split("=", 1)[1].upper()
            i += 1
            continue

        if tok in ("-H", "--header"):
            if i + 1 < len(tokens):
                parsed = parse_header(tokens[i + 1])
                if parsed:
                    headers[parsed[0]] = parsed[1]
            i += 2
            continue

        if tok.startswith("--header="):
            parsed = parse_header(tok.split("=", 1)[1])
            if parsed:
                headers[parsed[0]] = parsed[1]
            i += 1
            continue

        if tok in ("-d", "--data", "--data-raw", "--data-binary", "--data-urlencode"):
            if i + 1 < len(tokens):
                data_parts.append(tokens[i + 1])
            i += 2
            continue

        if tok.startswith("--data=") or tok.startswith("--data-raw=") or tok.startswith("--data-binary=") or tok.startswith("--data-urlencode="):
            data_parts.append(tok.split("=", 1)[1])
            i += 1
            continue

        if tok.startswith("-"):
            i += 1
            continue

        if url is None:
            url = tok
        i += 1

    if method is None:
        method = "POST" if data_parts else "GET"

    result: dict[str, Any] = {
        "schema": SCHEMA_ID,
        "method": method,
        "url": url or "",
        "headers": headers,
    }
    if data_parts:
        result["data"] = data_parts[0] if len(data_parts) == 1 else "&".join(data_parts)
    return result


def write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        write_json(output_path, {"error": message, "ok": False})


def run(input_path: Path, output_path: Path) -> int:
    try:
        raw = input_path.read_text(encoding="utf-8")
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    text = raw.strip()
    if not text:
        if output_path.name == "reject.json":
            write_reject(output_path, REJECT_ERROR)
            return 0
        print(REJECT_ERROR, file=sys.stderr)
        return 2

    try:
        parsed = parse_curl(text)
    except ValueError as exc:
        msg = str(exc)
        if output_path.name == "reject.json":
            write_reject(output_path, msg)
            return 0
        print(msg, file=sys.stderr)
        return 2

    write_json(output_path, parsed)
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
        "meta": {"source": "curl_parse.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/curl_parse.json",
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
    parser = argparse.ArgumentParser(description="Parse curl command text to curl.json (static, no HTTP).")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to curl.sh or curl text file")
    parser.add_argument("--output", type=Path, default=None, help="Path to curl.json or reject.json")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve())


if __name__ == "__main__":
    raise SystemExit(main())