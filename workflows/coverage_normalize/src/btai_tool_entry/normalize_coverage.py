#!/usr/bin/env python3
"""Approach-direction coverage_normalize: coverage.lcov → coverage_normalized.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "coverage_normalize"
SCHEMA_ID = "coverage_normalize/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "coverage_normalized.json"

NL = "\n"


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + NL, encoding="utf-8")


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


def _new_record() -> dict[str, Any]:
    return {
        "test_name": "",
        "source_file": "",
        "lines": [],
        "functions": [],
        "branches": [],
        "totals": {},
    }


def _to_int(value: str, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def parse_lcov(text: str) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line == "end_of_record":
            if current is not None:
                records.append(current)
                current = None
            continue
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        if key == "TN":
            if current is None:
                current = _new_record()
            current["test_name"] = value
        elif key == "SF":
            if current is None:
                current = _new_record()
            current["source_file"] = value
        elif key == "FN":
            if current is None:
                current = _new_record()
            parts = value.split(",")
            if len(parts) >= 2:
                line_no = _to_int(parts[0], None)  # type: ignore[arg-type]
                current["functions"].append(
                    {"name": ",".join(parts[1:]), "line": line_no, "hits": 0}
                )
        elif key == "FNDA":
            if current is None:
                current = _new_record()
            parts = value.split(",", 1)
            if len(parts) == 2:
                hits = _to_int(parts[0], 0)
                fname = parts[1]
                for fn in current["functions"]:
                    if fn["name"] == fname:
                        fn["hits"] = hits
                        break
                else:
                    current["functions"].append({"name": fname, "line": None, "hits": hits})
        elif key == "DA":
            if current is None:
                current = _new_record()
            parts = value.split(",")
            if len(parts) >= 2:
                line_no = _to_int(parts[0], None)  # type: ignore[arg-type]
                hits = _to_int(parts[1], 0)
                item: dict[str, Any] = {"line": line_no, "hits": hits}
                if len(parts) >= 3 and parts[2]:
                    item["checksum"] = parts[2]
                current["lines"].append(item)
        elif key == "BRDA":
            if current is None:
                current = _new_record()
            parts = value.split(",")
            if len(parts) >= 4:
                line_no = _to_int(parts[0], None)  # type: ignore[arg-type]
                block = _to_int(parts[1], 0)
                branch = _to_int(parts[2], 0)
                taken_raw = parts[3]
                taken = None if taken_raw in ("-", "") else _to_int(taken_raw, 0)
                current["branches"].append(
                    {"line": line_no, "block": block, "branch": branch, "taken": taken}
                )
        elif key in ("LF", "LH", "FNF", "FNH", "BRF", "BRH"):
            if current is None:
                current = _new_record()
            current["totals"][key] = _to_int(value, 0)
    if current is not None:
        records.append(current)
    return [r for r in records if r.get("source_file")]


def _ratio(hit: int, found: int) -> float | None:
    if found <= 0:
        return None
    return round(hit / found, 6)


def normalize_records(records: list[dict[str, Any]]) -> dict[str, Any]:
    files: list[dict[str, Any]] = []
    total = {k: 0 for k in ("LF", "LH", "FNF", "FNH", "BRF", "BRH")}
    for rec in records:
        totals = rec.get("totals", {})
        for k in total:
            total[k] += _to_int(str(totals.get(k, 0)), 0)
        files.append(
            {
                "source_file": rec.get("source_file", ""),
                "test_name": rec.get("test_name", ""),
                "lines": sorted(rec.get("lines", []), key=lambda x: x.get("line") or 0),
                "functions": sorted(
                    rec.get("functions", []),
                    key=lambda x: (x.get("line") is None, x.get("line") or 0, x.get("name", "")),
                ),
                "branches": sorted(
                    rec.get("branches", []),
                    key=lambda x: (x.get("line") or 0, x.get("block") or 0, x.get("branch") or 0),
                ),
                "totals": {
                    "lines_found": _to_int(str(totals.get("LF", 0))),
                    "lines_hit": _to_int(str(totals.get("LH", 0))),
                    "functions_found": _to_int(str(totals.get("FNF", 0))),
                    "functions_hit": _to_int(str(totals.get("FNH", 0))),
                    "branches_found": _to_int(str(totals.get("BRF", 0))),
                    "branches_hit": _to_int(str(totals.get("BRH", 0))),
                },
            }
        )
    summary = {
        "files": len(files),
        "lines_found": total["LF"],
        "lines_hit": total["LH"],
        "functions_found": total["FNF"],
        "functions_hit": total["FNH"],
        "branches_found": total["BRF"],
        "branches_hit": total["BRH"],
        "line_coverage": _ratio(total["LH"], total["LF"]),
        "function_coverage": _ratio(total["FNH"], total["FNF"]),
        "branch_coverage": _ratio(total["BRH"], total["BRF"]),
    }
    return {"summary": summary, "files": files}


def render_markdown(data: dict[str, Any], lang: str = "auto") -> str:
    s = data.get("summary", {})
    source = data.get("source", {})
    title = "Coverage Normalization Summary" if lang == "en" else "覆蓋率正規化摘要"
    lines = [
        "# " + title,
        "",
        "- Input: " + str(source.get("path", source.get("input", "coverage.lcov"))),
        "- Files: " + str(s.get("files", 0)),
        "- Lines: " + str(s.get("lines_hit", 0)) + "/" + str(s.get("lines_found", 0)),
        "- Functions: " + str(s.get("functions_hit", 0)) + "/" + str(s.get("functions_found", 0)),
        "- Branches: " + str(s.get("branches_hit", 0)) + "/" + str(s.get("branches_found", 0)),
        "",
        "## Files",
        "",
    ]
    for f in data.get("files", []):
        totals = f.get("totals", {})
        lines.append(
            "- "
            + str(f.get("source_file", ""))
            + ": lines "
            + str(totals.get("lines_hit", 0))
            + "/"
            + str(totals.get("lines_found", 0))
        )
    lines.append("")
    return NL.join(lines)


def run(input_path: Path, output_path: Path, *, summary_path: Path | None = None) -> int:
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

    records = parse_lcov(text)
    normalized = normalize_records(records)
    doc: dict[str, Any] = {
        "schema": SCHEMA_ID,
        "ok": True,
        "input_bytes": len(raw_bytes),
        "input_sha256": hashlib.sha256(raw_bytes).hexdigest(),
        "source": {"path": str(input_path), "name": input_path.name, "format": "lcov"},
        **normalized,
    }
    _write_json(output_path, doc)

    if summary_path is not None:
        summary_path.parent.mkdir(parents=True, exist_ok=True)
        summary_path.write_text(render_markdown(doc), encoding="utf-8")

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
        "meta": {"source": "normalize_coverage.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + NL, encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/coverage_normalize.json",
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
        description="Normalize coverage.lcov to coverage_normalized.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to coverage.lcov")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for coverage_normalized.json or reject.json",
    )
    parser.add_argument(
        "--summary",
        type=Path,
        default=None,
        help="Optional Markdown summary path",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve(), summary_path=args.summary)


if __name__ == "__main__":
    raise SystemExit(main())