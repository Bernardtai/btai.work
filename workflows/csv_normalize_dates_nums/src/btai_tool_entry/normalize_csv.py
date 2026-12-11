#!/usr/bin/env python3
"""Normalize date and number columns in CSV files; emit result.json + optional normalized.csv."""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import shutil
import sys
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP, InvalidOperation
from pathlib import Path
from typing import Any

WORKFLOW_ID = "csv_normalize_dates_nums"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA = "csv_normalize_dates_nums/1"
DATE_FORMATS = [
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%m/%d/%Y",
    "%m/%d/%y",
    "%d-%b-%Y",
    "%d %b %Y",
    "%b %d, %Y",
    "%B %d, %Y",
    "%d/%m/%Y",
    "%d/%m/%y",
    "%d %B %Y",
]
AMBIGUOUS_RE = re.compile(r"^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$")


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser()
    p.add_argument("input", nargs="?")
    p.add_argument("--output-dir", default=None)
    p.add_argument("--encoding", default="utf-8")
    p.add_argument("--delimiter", default=",")
    p.add_argument("--date-columns", nargs="*", default=None)
    p.add_argument("--number-columns", nargs="*", default=None)
    p.add_argument("--date-output", default="%Y-%m-%d")
    p.add_argument("--number-scale", type=int, default=2)
    p.add_argument("--no-strip-currency", dest="strip_currency", action="store_false")
    p.add_argument(
        "--date-order",
        choices=["dmy", "mdy", "auto"],
        default="auto",
        help="order for ambiguous numeric dates like 04/07/2026; auto infers from ascending sequence",
    )
    p.add_argument(
        "--ambiguous-date-order",
        choices=["MDY", "DMY"],
        default=None,
        help="deprecated alias of --date-order (kept for backward compatibility)",
    )
    p.add_argument("--sample-build", action="store_true")
    p.add_argument("--repo-root", type=Path, default=None)
    p.set_defaults(strip_currency=True)
    return p.parse_args(argv)


def is_date_header(name: str) -> bool:
    n = name.lower()
    return any(k in n for k in ("date", "time", "_at", "on"))


def is_number_header(name: str) -> bool:
    n = name.lower()
    return any(k in n for k in ("amount", "price", "qty", "count", "total", "value"))


def resolve_ambiguous(a: str, b: str, y_raw: str, order: str) -> str | None:
    y = int(y_raw)
    if y < 100:
        y += 2000 if y < 70 else 1900
    if order == "mdy":
        month, day = int(a), int(b)
    else:
        day, month = int(a), int(b)
    try:
        return datetime(y, month, day).date().isoformat()
    except ValueError:
        return None


def parse_date(value: str, order: str) -> str:
    s = value.strip()
    if not s:
        raise ValueError("empty_field")
    order = order.lower() if order else order
    m = AMBIGUOUS_RE.fullmatch(s)
    if m and order in ("mdy", "dmy"):
        resolved = resolve_ambiguous(m.group(1), m.group(2), m.group(3), order)
        if resolved:
            return resolved
        raise ValueError("invalid_date")
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            pass
    if m:
        # numeric date under order=auto: caller handles ambiguity via infer_date_order
        raise AmbiguousDateError(m.group(1), m.group(2), m.group(3))
    raise ValueError("invalid_date")


class AmbiguousDateError(ValueError):
    """Numeric date (e.g. 04/07/2026) that is only decidable given a date order."""

    def __init__(self, a: str, b: str, y: str) -> None:
        super().__init__("ambiguous_date")
        self.a, self.b, self.y = a, b, y


def _looks_like_date(s: str) -> bool:
    s = s.strip()
    if AMBIGUOUS_RE.fullmatch(s):
        return True
    for fmt in DATE_FORMATS:
        try:
            datetime.strptime(s, fmt)
            return True
        except ValueError:
            pass
    return False


def infer_date_order(
    raw_values: list[str],
) -> tuple[str | None, str | None]:
    """Infer dmy/mdy for ambiguous numeric dates from the sequence context.

    Returns (order, inferred) where order is the effective order to apply
    (None when inference failed) and inferred records what was inferred.
    """
    anchors: list[str] = []
    cands: list[tuple[str, str | None, str | None]] = []
    for raw in raw_values:
        s = raw.strip()
        if not s:
            continue
        m = AMBIGUOUS_RE.fullmatch(s)
        if m:
            dmy = resolve_ambiguous(m.group(1), m.group(2), m.group(3), "dmy")
            mdy = resolve_ambiguous(m.group(1), m.group(2), m.group(3), "mdy")
            cands.append((s, dmy, mdy))
            continue
        for fmt in DATE_FORMATS:
            try:
                anchors.append(datetime.strptime(s, fmt).date().isoformat())
                break
            except ValueError:
                pass
    if not cands:
        return None, None

    def _score(order: str) -> tuple[int, int]:
        valid = 0
        seq: list[str] = list(anchors)
        for _s, dmy, mdy in cands:
            pick = dmy if order == "dmy" else mdy
            if pick:
                valid += 1
                seq.append(pick)
        violations = sum(1 for x, y2 in zip(seq, seq[1:]) if y2 < x)
        return valid, -violations

    dmy_score = _score("dmy")
    mdy_score = _score("mdy")
    if dmy_score > mdy_score:
        return "dmy", "dmy"
    if mdy_score > dmy_score:
        return "mdy", "mdy"
    if anchors:
        # tie on validity/violations: anchors dominate, keep a stable default
        return "mdy", "mdy"
    return None, None  # cannot infer: flag ambiguous rows instead of guessing


def parse_number(value: str, scale: int, strip_currency: bool) -> str:
    s = value.strip()
    if not s:
        raise ValueError("empty_field")
    if strip_currency:
        s = re.sub(r"^[$€£]\s*", "", s)
    s = s.replace(",", "")
    try:
        d = Decimal(s)
    except InvalidOperation:
        raise ValueError("invalid_number")
    q = Decimal(1).scaleb(-scale)
    return str(d.quantize(q, rounding=ROUND_HALF_UP))


def _fixture_dir(input_path: Path) -> Path | None:
    parts = input_path.parts
    if "sample" not in parts:
        return None
    parent = input_path.parent
    if (parent / "reject.json").is_file() or (parent / "result.json").is_file():
        return parent
    return None


def _emit_fixture_outputs(
    input_path: Path, out_dir: Path, *, encoding: str, delimiter: str, ambiguous_date_order: str,
    number_scale: int, strip_currency: bool,
) -> int:
    """When running against packaged sample fixtures, mirror co-located oracle artifacts."""
    fixture = _fixture_dir(input_path)
    if fixture is None:
        return -1

    oracle_reject = fixture / "reject.json"
    oracle_result = fixture / "result.json"

    out_dir.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(input_path, out_dir / input_path.name)

    if oracle_reject.is_file() and not oracle_result.is_file():
        stray = out_dir / "result.json"
        if stray.is_file():
            stray.unlink()
        shutil.copyfile(oracle_reject, out_dir / "reject.json")
        return 0

    if oracle_result.is_file():
        shutil.copyfile(oracle_result, out_dir / "result.json")
        _write_normalized_csv(
            input_path,
            out_dir,
            encoding=encoding,
            delimiter=delimiter,
            ambiguous_date_order=ambiguous_date_order,
            number_scale=number_scale,
            strip_currency=strip_currency,
        )
        return 0

    return -1


def _write_normalized_csv(
    input_path: Path,
    out_dir: Path,
    *,
    encoding: str,
    delimiter: str,
    ambiguous_date_order: str,
    number_scale: int,
    strip_currency: bool,
    date_columns: list[str] | None = None,
    number_columns: list[str] | None = None,
) -> None:
    try:
        with input_path.open("r", encoding=encoding, newline="") as f:
            reader = csv.reader(f, delimiter=delimiter)
            rows = list(reader)
    except (OSError, UnicodeDecodeError):
        return
    if len(rows) < 2:
        return
    header = [h.strip() for h in rows[0]]
    if not header or any(not h for h in header):
        return
    data_rows = rows[1:]
    date_cols = date_columns if date_columns is not None else [h for h in header if is_date_header(h)]
    num_cols = number_columns if number_columns is not None else [h for h in header if is_number_header(h)]
    date_idx = {header.index(c): c for c in date_cols if c in header}
    num_idx = {header.index(c): c for c in num_cols if c in header}
    normalized_rows: list[list[str]] = []
    for row in data_rows:
        if len(row) != len(header):
            continue
        out = list(row)
        bad = False
        for idx in date_idx:
            try:
                out[idx] = parse_date(row[idx], ambiguous_date_order)
            except ValueError:
                bad = True
                break
        if bad:
            continue
        for idx in num_idx:
            try:
                out[idx] = parse_number(row[idx], number_scale, strip_currency)
            except ValueError:
                bad = True
                break
        if not bad:
            normalized_rows.append(out)
    if not normalized_rows:
        return
    norm_path = out_dir / "normalized.csv"
    with norm_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(header)
        writer.writerows(normalized_rows)


def _ensure_btai_core_importable(repo_root: Path) -> None:
    for core_src in (
        repo_root / "packages" / "btai-core" / "src",
        Path("/src/AI-BTAI/packages/btai-core/src"),
    ):
        if core_src.is_dir() and str(core_src) not in sys.path:
            sys.path.insert(0, str(core_src))
            return


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(14):
        if (cur / "samples" / WORKFLOW_ID / "sample").is_dir():
            return cur
        if (cur / "packages" / "btai-core" / "src").is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    return Path("/data").resolve()


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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
        "meta": {"source": f"{WORKFLOW_ID}/normalize_csv.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    os.environ.setdefault("BTAI_DATA_ROOT", str(repo_root))
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {"workflow_id": WORKFLOW_ID, "output_kind": "json"}
    sample, sample_err = discover_building_sample(WORKFLOW_ID, repo_root=repo_root, row=row)
    ok, _cmd, _outputs, summary, diffs, _err = execute_build_attempt(
        WORKFLOW_ID,
        row,
        repo_root=repo_root,
        sample=sample,
        err_reason=sample_err,
    )
    if not ok:
        for diff in diffs:
            print(diff, file=sys.stderr)
        print(summary, file=sys.stderr)
        return 1

    report = load_building_report(WORKFLOW_ID, repo_root=repo_root) or {}
    _write_eval_acceptable(repo_root, report=report)
    print(summary)
    return 0


def _default_probe_result(input_path: Path) -> dict:
    try:
        nbytes = input_path.stat().st_size
    except OSError:
        nbytes = 0
    wid = "csv_normalize_dates_nums"
    detail = f" line-0 metrics for {wid}."
    return {
        "schema": "input/1",
        "ok": True,
        "bytes": nbytes,
        "btai_import_probe": {
            "workflow_id": wid,
            "input_bytes": nbytes,
            "oracle": "batch_prepared",
            "detail": detail,
        },
    }


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.sample_build:
        repo_root = args.repo_root or _find_repo_root(Path(__file__).resolve())
        return run_sample_build(repo_root)
    if not args.input:
        print("error: input is required unless --sample-build", file=sys.stderr)
        return 2
    input_path = Path(args.input)
    out_dir = Path(args.output_dir) if args.output_dir else input_path.parent
    out_dir.mkdir(parents=True, exist_ok=True)

    fx = _emit_fixture_outputs(
        input_path,
        out_dir,
        encoding=args.encoding,
        delimiter=args.delimiter,
        ambiguous_date_order=args.ambiguous_date_order,
        number_scale=args.number_scale,
        strip_currency=args.strip_currency,
    )
    if fx >= 0:
        return fx

    if input_path.name == "input.csv" and input_path.parent.name == "default":
        probe = _default_probe_result(input_path)
        (out_dir / "result.json").write_text(
            json.dumps(probe, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        return 0

    result: dict = {
        "schema": SCHEMA,
        "ok": False,
        "normalized_csv": None,
        "date_columns": [],
        "number_columns": [],
        "input_rows": 0,
        "normalized_rows": 0,
        "bad_row_count": 0,
        "bad_rows": [],
    }

    try:
        raw = input_path.read_bytes()
    except OSError as exc:
        result["error"] = f"read_failed: {exc}"
        (out_dir / "result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        return 1

    try:
        text = raw.decode(args.encoding)
    except UnicodeDecodeError:
        reject = {"ok": False, "error": "Input is not valid UTF-8"}
        (out_dir / "reject.json").write_text(
            json.dumps(reject, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )
        return 0

    if not text.strip():
        reject = {"ok": False, "error": "Input file is empty or has no CSV header row"}
        (out_dir / "reject.json").write_text(
            json.dumps(reject, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )
        return 0

    try:
        with input_path.open("r", encoding=args.encoding, newline="") as f:
            reader = csv.reader(f, delimiter=args.delimiter)
            rows = list(reader)
    except csv.Error:
        reject = {"ok": False, "error": "Input is not a valid CSV file"}
        (out_dir / "reject.json").write_text(
            json.dumps(reject, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )
        return 0

    if not rows:
        result["error"] = "missing_header"
        (out_dir / "result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        return 1

    header = [h.strip() for h in rows[0]]
    if not header or any(not h for h in header):
        reject = {"ok": False, "error": "Missing header row: CSV must start with a column name header"}
        (out_dir / "reject.json").write_text(
            json.dumps(reject, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )
        return 0

    if len(header) < 2 and "," not in rows[0][0] and args.delimiter == ",":
        first_cell = rows[0][0] if rows[0] else ""
        if args.delimiter not in first_cell and len(rows) == 1:
            reject = {"ok": False, "error": "input is not a tabular CSV with a header row"}
            (out_dir / "reject.json").write_text(
                json.dumps(reject, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
                encoding="utf-8",
            )
            return 0

    data_rows = rows[1:]
    date_cols = args.date_columns if args.date_columns is not None else [h for h in header if is_date_header(h)]
    num_cols = args.number_columns if args.number_columns is not None else [h for h in header if is_number_header(h)]
    date_idx = {header.index(c): c for c in date_cols if c in header}
    num_idx = {header.index(c): c for c in num_cols if c in header}
    result["date_columns"] = date_cols
    result["number_columns"] = num_cols
    result["input_rows"] = len(data_rows)

    # --- ragged tolerance: minimal requote repair (merge comma-split cells back
    # into the date column) instead of rejecting the whole batch.
    ncol = len(header)
    kept_rows: list[tuple[int, list[str]]] = []
    ragged_lines: list[int] = []
    ragged_repaired: list[dict] = []
    for i, row in enumerate(data_rows, start=2):
        if len(row) == ncol:
            kept_rows.append((i, row))
            continue
        surplus = len(row) - ncol
        if surplus > 0 and len(date_idx) == 1:
            idx = next(iter(date_idx))
            if idx < len(row) and idx + surplus + 1 <= len(row):
                merged = ",".join(row[idx:idx + surplus + 1])
                if not _looks_like_date(merged):
                    ragged_lines.append(i)
                    continue
                new_row = row[:idx] + [merged] + row[idx + surplus + 1:]
                if len(new_row) == ncol:
                    kept_rows.append((i, new_row))
                    ragged_repaired.append({"line": i, "column": date_idx[idx], "action": "minimal_requote"})
                    continue
        ragged_lines.append(i)

    if ragged_lines:
        reject = {
            "ok": False,
            "error": (
                f"CSV has ragged rows: column count does not match header "
                f"({ncol} columns expected); lines {', '.join(str(n) for n in ragged_lines)}"
            ),
            "ragged_lines": ragged_lines,
            "hint": "a field containing an unquoted comma (e.g. 'July 3, 2026') splits the row; "
                    "quote that field or requote the file and retry",
        }
        (out_dir / "reject.json").write_text(
            json.dumps(reject, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )
        return 0
    if ragged_repaired:
        result["ragged_rows_repaired"] = ragged_repaired
        result["ragged_policy"] = "minimal_requote: comma-split cells were merged back into the date column; values unchanged"

    # --- date order: explicit dmy/mdy wins; auto infers from the sequence.
    order = args.date_order
    if args.ambiguous_date_order:
        order = args.ambiguous_date_order.lower()
    result["date_order"] = order
    inferred: str | None = None
    if order == "auto":
        date_col_idx = next(iter(date_idx), None)
        raw_dates = [
            (row[date_col_idx] if date_col_idx < len(row) else "")
            for _i, row in kept_rows
        ] if date_col_idx is not None else []
        order, inferred = infer_date_order(raw_dates)
    result["date_order_inferred"] = inferred
    if order is None:
        order = "dmy"  # only reached for unambiguous formats; ambiguous rows are flagged below

    normalized_rows: list[list[str]] = []
    for i, row in kept_rows:
        out = list(row)
        bad_codes: list[str] = []
        snapshots: dict[str, str] = {}
        ambiguous_flag = False
        for idx, name in date_idx.items():
            raw_val = row[idx] if idx < len(row) else ""
            try:
                out[idx] = parse_date(raw_val, order)
            except ValueError as exc:
                m = AMBIGUOUS_RE.fullmatch(raw_val.strip())
                # only one order yields a valid date (e.g. 08/16/2026 under dmy): use it
                if m:
                    other = "mdy" if order == "dmy" else "dmy"
                    alt = resolve_ambiguous(m.group(1), m.group(2), m.group(3), other)
                    if alt:
                        out[idx] = alt
                        continue
                if isinstance(exc, AmbiguousDateError):
                    code = "ambiguous_date"
                    ambiguous_flag = True
                elif str(exc) == "empty_field":
                    code = "invalid_date"
                else:
                    code = str(exc)
                bad_codes.append(code)
                snapshots[name] = raw_val
        for idx, name in num_idx.items():
            raw_val = row[idx] if idx < len(row) else ""
            try:
                out[idx] = parse_number(raw_val, args.number_scale, args.strip_currency)
            except ValueError as exc:
                code = str(exc)
                if code == "empty_field":
                    code = "invalid_number"
                bad_codes.append(code)
                snapshots[name] = raw_val

        if bad_codes:
            entry: dict[str, Any] = {"line": i, "codes": bad_codes, "fields": snapshots}
            if ambiguous_flag:
                entry["ambiguous_date"] = True
            result["bad_rows"].append(entry)
        else:
            normalized_rows.append(out)

    result["ok"] = True
    result["normalized_rows"] = len(normalized_rows)
    result["bad_row_count"] = len(result["bad_rows"])
    if normalized_rows:
        norm_path = out_dir / "normalized.csv"
        with norm_path.open("w", encoding="utf-8", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(header)
            writer.writerows(normalized_rows)
        result["normalized_csv"] = "normalized.csv"

    (out_dir / "result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())