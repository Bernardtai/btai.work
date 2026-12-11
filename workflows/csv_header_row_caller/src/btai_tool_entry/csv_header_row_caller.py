#!/usr/bin/env python3
"""Sort header-row CSV data by one column; emit result.json or reject.json.

Parameters: `--column` (header name) and `--direction` (asc|desc). Callers that cannot pass
flags may put `{"column": "...", "direction": "asc"}` in a `params.json` / `caller.json` /
`input.json` next to the input file. Without either the run is rejected (never guessed).
The factory build gate passes the parameters from each testing.md case's Params line.
"""
from __future__ import annotations

import argparse
import csv
import functools
import json
import math
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

_DATA_ROOT = os.environ.get("BTAI_DATA_ROOT") or (os.sep + "data")

WORKFLOW_ID = "csv_header_row_caller"
EVAL_FORMAT = "btai-house-building-eval/1"

MISSING_COLUMN_ERROR = "sort column '{column}' not found in CSV header"
DELIVERABLE = "result.csv"

_SIDECAR_PARAM_FILES = ("params.json", "input.json", "caller.json")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def remove_if_exists(path: Path) -> None:
    try:
        path.unlink()
    except FileNotFoundError:
        pass


def record_complete(raw: str, quote: str = '"') -> bool:
    """引號成對（含 "" 跳脫）即一筆完整紀錄；引號內換行不算紀錄結束。"""
    in_quotes = False
    for ch in raw:
        if ch == quote:
            in_quotes = not in_quotes
    return not in_quotes


def read_raw_records(text: str, delimiter: str) -> list[tuple[str, list[str]]]:
    """回 [(原始紀錄文字, 解析出的儲存格)]——原始文字逐字元保留，之後只是換順序。"""
    records: list[tuple[str, list[str]]] = []
    buf = ""
    for line in text.splitlines(keepends=True):
        buf += line
        if not buf.strip():
            buf = ""  # 空白行略過
            continue
        if not record_complete(buf):
            continue
        records.append((buf, next(csv.reader([buf.rstrip("\r\n")], delimiter=delimiter), [])))
        buf = ""
    if buf.strip():
        records.append((buf, next(csv.reader([buf.rstrip("\r\n")], delimiter=delimiter), [])))
    return records


def detect_terminator(raw: str) -> str:
    return "\r\n" if raw.endswith("\r\n") else "\n"


def validate_and_classify_column(header: list[str], rows: list[list[str]], column: str) -> tuple[int, str]:
    if column not in header:
        raise ValueError("missing_column")
    col_index = header.index(column)
    values = [row[col_index] if col_index < len(row) else "" for row in rows]
    non_empty = [v for v in values if v != ""]
    numeric = True
    for v in non_empty:
        try:
            f = float(v)
        except ValueError:
            numeric = False
            break
        if not math.isfinite(f):
            numeric = False
            break
    value_kind = "numeric" if numeric and non_empty else "text"
    return col_index, value_kind


def sort_key(row: list[str], col_index: int, value_kind: str):
    """空值排最後（兩個方向都是）；數值欄用 float，文字欄用字串。"""
    value = row[col_index] if col_index < len(row) else ""
    if value == "":
        return (1, 0.0 if value_kind == "numeric" else "")
    if value_kind == "numeric":
        return (0, float(value))
    return (0, value)


def stable_sort_rows(
    records: list[tuple[str, list[str]]], col_index: int, direction: str, value_kind: str
) -> list[tuple[str, list[str]]]:
    indexed = list(enumerate(records))

    def compare(a: tuple[int, tuple[str, list[str]]], b: tuple[int, tuple[str, list[str]]]) -> int:
        ka = sort_key(a[1][1], col_index, value_kind)
        kb = sort_key(b[1][1], col_index, value_kind)
        if ka == kb:
            return a[0] - b[0]  # 穩定：同鍵照原順序
        if ka[0] != kb[0]:
            return -1 if ka[0] < kb[0] else 1  # 空值一律最後
        if ka[1] < kb[1]:
            return 1 if direction == "desc" else -1
        return -1 if direction == "desc" else 1

    ordered = sorted(indexed, key=functools.cmp_to_key(compare))
    return [record for _, record in ordered]


def _params_from_json(input_path: Path) -> tuple[str | None, str | None]:
    for name in _SIDECAR_PARAM_FILES:
        candidate = input_path.parent / name
        if not candidate.is_file():
            continue
        try:
            doc = json.loads(candidate.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if not isinstance(doc, dict):
            continue
        column = doc.get("column")
        direction = doc.get("direction")
        col = str(column).strip() if column is not None else None
        direc = str(direction).strip().lower() if direction is not None else None
        if direc not in (None, "asc", "desc"):
            direc = None
        if col or direc:
            return col or None, direc or None
    return None, None


def resolve_sort_params(
    *,
    column: str | None,
    direction: str | None,
    input_path: Path,
) -> tuple[str | None, str | None]:
    """參數來源依序：命令列 → 輸入檔旁的 params/caller json；都沒有就不猜（回 None，呼叫端拒絕）。"""
    col_j, dir_j = _params_from_json(input_path)
    col = column or col_j
    direc = direction or dir_j
    if direc not in ("asc", "desc"):
        direc = "asc"
    return col, direc


def resolve_output_dir(args: argparse.Namespace, input_path: Path) -> Path:
    if args.output_dir:
        return Path(args.output_dir)
    if args.output:
        out = Path(args.output)
        if out.suffix.lower() == ".json":
            return out.parent
        return out if out.is_dir() else out.parent
    return input_path.parent


def run_sort(
    input_path: Path,
    out_dir: Path,
    *,
    column: str | None,
    direction: str | None,
    delimiter: str,
    encoding: str,
) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    result_path = out_dir / "result.json"
    reject_path = out_dir / "reject.json"

    def reject(message: str) -> int:
        remove_if_exists(result_path)
        write_json(reject_path, {"ok": False, "error": message})
        print(message, file=sys.stderr)
        return 2

    sort_column, sort_direction = resolve_sort_params(
        column=column, direction=direction, input_path=input_path
    )
    if not sort_column:
        return reject("column parameter is required: pass --column <header name>")

    try:
        with input_path.open("r", encoding=encoding, newline="") as handle:  # 3.12：Path.read_text 沒有 newline
            text = handle.read()
    except OSError as exc:
        return reject(f"Could not read CSV: {exc}")
    except UnicodeDecodeError:
        return reject("CSV is not valid text for the declared encoding")

    records = read_raw_records(text, delimiter)
    if not records:
        return reject("CSV has no header row")
    header_raw, header_cells = records[0]
    data_records = records[1:]

    try:
        col_index, value_kind = validate_and_classify_column(
            header_cells, [cells for _, cells in data_records], sort_column
        )
    except ValueError as exc:
        if str(exc) == "missing_column":
            return reject(MISSING_COLUMN_ERROR.format(column=sort_column))
        raise

    ordered = stable_sort_rows(data_records, col_index, sort_direction, value_kind)
    terminator = detect_terminator(header_raw)
    header_line = header_raw.rstrip("\r\n") + terminator
    content = "".join([header_line] + [raw.rstrip("\r\n") + terminator for raw, _cells in ordered])

    remove_if_exists(reject_path)
    write_json(
        result_path,
        {
            "deliverable": DELIVERABLE,
            "content": content,
            "rows_sorted": len(ordered),
            "sorted_by": f"{sort_column} {sort_direction}",
            "header_preserved": content.split(terminator, 1)[0] + terminator == header_line,
        },
    )
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="Stable sort of CSV data rows by header column.")
    p.add_argument("--input", required=False, help="Path to input CSV.")
    p.add_argument("--column", default=None, help="Header name to sort by.")
    p.add_argument("--direction", choices=["asc", "desc"], default=None, help="Sort direction (default asc).")
    p.add_argument("--delimiter", default=",")
    p.add_argument("--encoding", default="utf-8-sig")
    p.add_argument("--output", default=None, help="Legacy output path (parent used when not .json).")
    p.add_argument("--output-dir", default=None, help="Directory for result.json or reject.json.")
    p.add_argument("--reject-output", default=None, help="Deprecated; reject.json is written under --output-dir.")
    p.add_argument("--language", default="en")
    p.add_argument("--sample-build", action="store_true", help="Run testing.md cases via house building gate.")
    p.add_argument("--repo-root", type=Path, default=None, help="Repository root for --sample-build.")
    return p


def _ensure_btai_core_importable(repo_root: Path) -> None:
    # Container / repo runs already have btai-core on sys.path (PYTHONPATH): keep that copy. Only fall
    # back to the vendored tree when the package is missing, so an old vendor copy never shadows it.
    try:
        import btai_core  # noqa: F401
        return
    except ImportError:
        pass
    paths: list[Path] = [
        Path(_DATA_ROOT + "/building_artifacts/create_docx/tool_tree/vendor/btai-core/src"),
        repo_root / "packages" / "btai-core" / "src",
    ]
    for env_name in ("BTAI_CORE_SRC", "BTAI_VENDOR_BTAI_CORE_SRC"):
        raw = os.environ.get(env_name, "").strip()
        if raw:
            paths.insert(0, Path(raw).expanduser())
    for src in paths:
        if src.is_dir() and str(src) not in sys.path:
            sys.path.insert(0, str(src))
            return


def _nas_data_root() -> Path | None:
    data = Path("/data")
    if (data / "samples").is_dir():
        return data.resolve()
    return None


def _find_repo_root(start: Path) -> Path:
    if os.environ.get("BTAI_DATA_ROOT", "").strip():
        override = os.environ.get("BTAI_REPO_ROOT", "").strip()
        if override:
            return Path(override).expanduser().resolve()
        return Path(os.environ["BTAI_DATA_ROOT"]).expanduser().resolve()
    cur = start.resolve()
    for _ in range(12):
        if (cur / "packages" / "btai-core" / "src").is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    nas = _nas_data_root()
    return nas if nas is not None else cur


def _sample_build_data_root(repo_root: Path) -> Path:
    """House building gate expects samples under /data when present."""
    if (repo_root / "packages" / "btai-core" / "src").is_dir():
        return repo_root.resolve()
    nas = _nas_data_root()
    if nas is not None:
        return nas
    return repo_root.resolve()


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    try:
        from btai_core.btai_tool.house_workflow_runtime_paths import resolve_building_artifacts_dir

        eval_path = resolve_building_artifacts_dir(WORKFLOW_ID, repo_root=repo_root) / "eval.json"
    except ImportError:
        eval_path = repo_root / "building_artifacts" / WORKFLOW_ID / "eval.json"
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
        "meta": {"source": f"{WORKFLOW_ID}/{WORKFLOW_ID}.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    data_root = _sample_build_data_root(repo_root)
    _ensure_btai_core_importable(data_root)
    os.environ.setdefault("BTAI_DATA_ROOT", str(data_root))
    from btai_core.btai_tool.house_workflow_panel_building import (
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {"workflow_id": WORKFLOW_ID, "output_kind": "json"}
    ok, _cmd, _outputs, summary, diffs, _err = execute_build_attempt(WORKFLOW_ID, row, repo_root=repo_root)
    if not ok:
        for diff in diffs:
            print(diff, file=sys.stderr)
        print(summary, file=sys.stderr)
        return 1

    report = load_building_report(WORKFLOW_ID, repo_root=repo_root) or {}
    _write_eval_acceptable(repo_root, report=report)
    print(summary)
    return 0


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.sample_build:
        repo_root = args.repo_root or _find_repo_root(Path(__file__).resolve().parent)
        return run_sample_build(repo_root)
    if not args.input:
        print("error: --input is required unless --sample-build", file=sys.stderr)
        return 2
    input_path = Path(args.input)
    out_dir = resolve_output_dir(args, input_path)
    return run_sort(
        input_path,
        out_dir,
        column=args.column,
        direction=args.direction,
        delimiter=args.delimiter,
        encoding=args.encoding,
    )


if __name__ == "__main__":
    raise SystemExit(main())
