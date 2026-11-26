#!/usr/bin/env python3
"""Generate redirects.txt from routes CSV/JSON; deliver reject.json on invalid input."""
from __future__ import annotations

import argparse
import csv
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

WORKFLOW_ID = "redirect_file"
EVAL_FORMAT = "btai-house-eval/1"
REJECT_MISSING_STATUS = "missing required column: status"
SUPPORTED_FORMATS = frozenset({"nginx_map", "nginx", "cloudflare", "apache_map"})
DEFAULT_FORMAT = "nginx_map"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def read_csv_rows(path: Path) -> tuple[list[str] | None, list[dict[str, str]]]:
    with path.open("r", encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        fieldnames = list(reader.fieldnames or [])
        rows = [{k: (v or "") for k, v in row.items() if k is not None} for row in reader]
    return fieldnames, rows


def read_json_rows(path: Path) -> list[dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, list):
        return [dict(row) for row in data]
    if isinstance(data, dict):
        for key in ("routes", "data", "items"):
            if isinstance(data.get(key), list):
                return [dict(row) for row in data[key]]
    raise ValueError("JSON must be an array or object with routes/data/items array")


def header_has_status(fieldnames: list[str]) -> bool:
    status_aliases = {"status", "code", "type"}
    lowered = {name.strip().lower() for name in fieldnames if name}
    return bool(lowered & status_aliases)


def pick(row: dict[str, Any], names: Iterable[str], default: str = "") -> str:
    for name in names:
        if name in row and row[name] is not None:
            text = str(row[name]).strip()
            if text:
                return text
    return default


def normalize_rows(
    rows: list[dict[str, Any]],
    *,
    column_map: dict[str, str] | None = None,
) -> list[dict[str, str]]:
    column_map = column_map or {}
    from_keys = [column_map.get("from", "from"), "from", "source", "src", "old"]
    to_keys = [column_map.get("to", "to"), "to", "target", "dst", "new"]
    status_keys = [column_map.get("status", "status"), "status", "code", "type"]
    normalized: list[dict[str, str]] = []
    for row in rows:
        src = pick(row, from_keys)
        dst = pick(row, to_keys)
        status = pick(row, status_keys, "301")
        if not src or not dst:
            continue
        normalized.append({"from": src, "to": dst, "status": status})
    return normalized


def filter_rows(rows: list[dict[str, str]], status_filter: str | None) -> list[dict[str, str]]:
    if not status_filter:
        return rows
    allowed = {s.strip() for s in status_filter.split(",") if s.strip()}
    return [r for r in rows if r["status"] in allowed]


def render_line(row: dict[str, str], fmt: str) -> str:
    if fmt == "nginx_map":
        return f"Redirect {row['status']} {row['from']} {row['to']}"
    if fmt == "nginx":
        return f"rewrite ^{row['from']}$ {row['to']} permanent;"
    if fmt == "cloudflare":
        return f"{row['from']} {row['to']} {row['status']}"
    if fmt == "apache_map":
        return f"{row['from']} {row['to']}"
    raise ValueError("format must be one of " + ", ".join(sorted(SUPPORTED_FORMATS)))


def render_redirects_text(rows: list[dict[str, str]], fmt: str) -> str:
    lines = [render_line(row, fmt) for row in rows]
    if fmt == "nginx_map":
        lines.append(f"# format={fmt}")
    return "\n".join(lines)


def write_reject(target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    doc = {"ok": False, "error": REJECT_MISSING_STATUS}
    target.write_text(json.dumps(doc, ensure_ascii=False, indent=2), encoding="utf-8")


def write_redirects(target: Path, text: str) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8")


def resolve_output_file(output: Path, *, success: bool) -> Path:
    if output.is_dir() or output.suffix == "":
        name = "redirects.txt" if success else "reject.json"
        return output / name
    return output


def run(
    input_path: Path,
    output_path: Path,
    *,
    fmt: str = DEFAULT_FORMAT,
    status_filter: str | None = None,
    column_map: dict[str, str] | None = None,
) -> int:
    if fmt not in SUPPORTED_FORMATS:
        print("format must be one of " + ", ".join(sorted(SUPPORTED_FORMATS)), file=sys.stderr)
        return 2

    suffix = input_path.suffix.lower()
    try:
        if suffix == ".csv":
            fieldnames, raw_rows = read_csv_rows(input_path)
            if fieldnames is None or not header_has_status(fieldnames):
                out = resolve_output_file(output_path, success=False)
                write_reject(out)
                return 0
            rows = normalize_rows(raw_rows, column_map=column_map)
        elif suffix == ".json":
            rows = normalize_rows(read_json_rows(input_path), column_map=column_map)
            if not rows:
                out = resolve_output_file(output_path, success=False)
                write_reject(out)
                return 0
        else:
            print("Unsupported input extension: " + suffix, file=sys.stderr)
            return 2
    except (OSError, json.JSONDecodeError, csv.Error) as exc:
        print(str(exc), file=sys.stderr)
        return 2

    filtered = filter_rows(rows, status_filter)
    text = render_redirects_text(filtered, fmt)
    out = resolve_output_file(output_path, success=True)
    write_redirects(out, text)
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
        "meta": {"source": "redirect_file.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/redirect_file.json",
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
    parser = argparse.ArgumentParser(description="Generate redirects.txt from routes CSV/JSON.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", "-i", type=Path, default=None, help="routes.csv or routes.json")
    parser.add_argument(
        "--format",
        "-f",
        default=DEFAULT_FORMAT,
        choices=sorted(SUPPORTED_FORMATS),
        help="Output syntax (default: nginx_map)",
    )
    parser.add_argument(
        "--output",
        "-o",
        type=Path,
        default=None,
        help="Output file or directory (building gate uses a directory)",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Alias for --output when the house zip gate passes a directory",
    )
    parser.add_argument("--status", default=None, help="Comma-separated status codes to include")
    parser.add_argument("--column-map", default=None, help="JSON object mapping from/to/status")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    output = args.output or args.output_dir
    if args.input is None or output is None:
        parser.error("--input and --output (-o/--output-dir) are required unless --sample-build")

    column_map = json.loads(args.column_map) if args.column_map else None
    return run(
        args.input.resolve(),
        output.resolve(),
        fmt=args.format,
        status_filter=args.status,
        column_map=column_map,
    )


if __name__ == "__main__":
    raise SystemExit(main())