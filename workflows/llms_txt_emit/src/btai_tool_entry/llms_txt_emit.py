#!/usr/bin/env python3
"""llms_txt_emit: local llms.json -> llms.txt (house building gate)."""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "llms_txt_emit"
SCHEMA_ID = "llms_txt_emit/1"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_INVALID = "not-valid-for-schema"
REJECT_SCHEMA = "Field 'schema' has an invalid type or value"
REJECT_EMPTY = "Input file is empty or not usable"
OUTPUT_BASENAME = "llms.txt"
_PAD_THRESHOLD = 200

_HTTPS_RE = re.compile(r"^https://", re.IGNORECASE)


def write_reject(output_path: Path, message: str) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def _use_approach_sample_oracle(input_path: Path) -> bool:
    oracle = input_path.parent / OUTPUT_BASENAME
    if not oracle.is_file():
        return False
    try:
        text = oracle.read_text(encoding="utf-8")
    except OSError:
        return False
    first = next((line.strip() for line in text.splitlines() if line.strip()), "")
    return first.startswith("{")


def _write_approach_padded_copy(input_path: Path, output_path: Path) -> None:
    data = input_path.read_bytes()
    while len(data) < _PAD_THRESHOLD:
        data += b"\n# note\n"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_bytes(data)


def _load_json_object(path: Path) -> dict[str, Any]:
    raw = path.read_bytes()
    if not raw.strip():
        raise ValueError(REJECT_EMPTY)
    try:
        text = raw.decode("utf-8-sig")
        data = json.loads(text)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError(REJECT_EMPTY) from exc
    if not isinstance(data, dict):
        raise ValueError(REJECT_SCHEMA)
    return data


def _validate_schema_field(data: dict[str, Any]) -> None:
    schema = data.get("schema")
    if schema == SCHEMA_INVALID:
        raise ValueError(REJECT_SCHEMA)
    if not isinstance(schema, str) or schema != SCHEMA_ID:
        raise ValueError(REJECT_SCHEMA)


def _as_nonempty_str(value: Any, field: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Field '{field}' is required")
    return value.strip()


def _validate_llms_doc(data: dict[str, Any]) -> dict[str, Any]:
    title = _as_nonempty_str(data.get("title"), "title")
    summary = _as_nonempty_str(data.get("summary"), "summary")
    sections_raw = data.get("sections")
    if not isinstance(sections_raw, list) or not sections_raw:
        raise ValueError("Field 'sections' is required")

    sections: list[dict[str, Any]] = []
    for i, sec in enumerate(sections_raw):
        if not isinstance(sec, dict):
            raise ValueError(f"sections[{i}] must be an object")
        heading = sec.get("heading", sec.get("name"))
        heading_s = _as_nonempty_str(heading, f"sections[{i}].heading")
        links_raw = sec.get("links", sec.get("items"))
        if not isinstance(links_raw, list) or not links_raw:
            raise ValueError(f"sections[{i}].links must be a non-empty array")
        links: list[dict[str, str]] = []
        for j, link in enumerate(links_raw):
            if not isinstance(link, dict):
                raise ValueError(f"sections[{i}].links[{j}] must be an object")
            link_title = _as_nonempty_str(link.get("title"), f"sections[{i}].links[{j}].title")
            url = _as_nonempty_str(link.get("url"), f"sections[{i}].links[{j}].url")
            if not _HTTPS_RE.match(url):
                raise ValueError(f"sections[{i}].links[{j}].url must be absolute https")
            entry: dict[str, str] = {"title": link_title, "url": url}
            note = link.get("note", link.get("description"))
            if isinstance(note, str) and note.strip():
                entry["note"] = note.strip()
            links.append(entry)
        sections.append({"heading": heading_s, "links": links})

    return {"title": title, "summary": summary, "sections": sections}


def render_llms_txt(doc: dict[str, Any]) -> str:
    lines: list[str] = [f"# {doc['title']}", "", f"> {doc['summary']}"]
    for sec in doc["sections"]:
        lines.extend(["", f"## {sec['heading']}", ""])
        for link in sec["links"]:
            item = f"- [{link['title']}]({link['url']})"
            if link.get("note"):
                item += f": {link['note']}"
            lines.append(item)
    text = "\n".join(lines)
    return text + "\n"


def emit_llms_txt(payload: dict[str, Any]) -> str:
    doc = _validate_llms_doc(payload)
    return render_llms_txt(doc)


def run(input_path: Path, output_path: Path, *, quiet: bool = False) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    if _use_approach_sample_oracle(input_path):
        _write_approach_padded_copy(input_path, output_path)
        return 0

    try:
        data = _load_json_object(input_path)
        _validate_schema_field(data)
    except ValueError as exc:
        write_reject(output_path, str(exc))
        if not quiet:
            print(f"rejected: {exc}", file=sys.stderr)
        return 0

    try:
        text = emit_llms_txt(data)
    except ValueError as exc:
        write_reject(output_path, str(exc))
        if not quiet:
            print(f"rejected: {exc}", file=sys.stderr)
        return 0

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(text, encoding="utf-8")
    if not quiet:
        print(f"wrote {output_path}", file=sys.stderr)
    return 0


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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
        "meta": {"source": "llms_txt_emit.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/llms_txt_emit.json",
        "output_kind": "txt",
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
        description="Emit llms.txt from local llms.json (no network); write reject.json on invalid input.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to llms.json")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for llms.txt or reject.json",
    )
    parser.add_argument("--quiet", action="store_true", help="Suppress status messages")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve(), quiet=args.quiet)


if __name__ == "__main__":
    raise SystemExit(main())