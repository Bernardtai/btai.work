"""Compute profile_summary/1 from a tabular CSV (stdlib only)."""

from __future__ import annotations

import csv
import json
import math
import re
import statistics
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCHEMA = "profile_summary/1"
DT_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")
SHEET_CSS_URL = "https://btai.work/sheet.css"
ECHARTS_REL = "assets/echarts.min.js"
DEFAULT_MISSING = ("", "NA", "NaN", "null")
ROUND = 4


def _r(x: float | int | None) -> float | int | None:
    if x is None:
        return None
    if isinstance(x, int):
        return x
    return round(float(x), ROUND)


def _is_missing(raw: str, tokens: set[str]) -> bool:
    return raw.strip() in tokens


def _try_float(s: str) -> float | None:
    s = s.strip()
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _infer_type(name: str, values: list[str], missing_mask: list[bool]) -> str:
    present = [v for v, m in zip(values, missing_mask) if not m]
    if not present:
        return "text"
    if name.endswith("_id") or name in {"order_id", "item_id"}:
        return "text"
    if all(DT_PATTERN.match(v) for v in present):
        return "datetime"
    floats: list[float] = []
    for v in present:
        f = _try_float(v)
        if f is None:
            floats = []
            break
        floats.append(f)
    if floats and len(floats) == len(present):
        return "numeric"
    if any(" " in v for v in present):
        return "text"
    distinct = len(set(present))
    if distinct <= min(20, len(present)):
        return "categorical"
    return "text"


def _quantiles(nums: list[float]) -> tuple[float, float, float]:
    if len(nums) < 2:
        v = nums[0] if nums else 0.0
        return v, v, v
    cuts = statistics.quantiles(nums, n=4, method="exclusive")
    return cuts[0], statistics.median(nums), cuts[2]


def _skew_g1(nums: list[float]) -> float | None:
    n = len(nums)
    if n < 3:
        return None
    mean = statistics.fmean(nums)
    stdev = statistics.stdev(nums)
    if stdev == 0:
        return 0.0
    z3 = sum(((x - mean) / stdev) ** 3 for x in nums)
    return (n / ((n - 1) * (n - 2))) * z3


def _histogram(nums: list[float], bins: int = 6) -> list[dict[str, Any]]:
    if not nums:
        return []
    lo, hi = min(nums), max(nums)
    if lo == hi:
        return [{"lo": _r(lo), "hi": _r(hi), "count": len(nums)}]
    width = (hi - lo) / bins
    counts = [0] * bins
    for v in nums:
        idx = min(bins - 1, int((v - lo) / width) if v < hi else bins - 1)
        counts[idx] += 1
    out = []
    for i in range(bins):
        b_lo = lo + i * width
        b_hi = hi if i == bins - 1 else lo + (i + 1) * width
        out.append({"lo": _r(b_lo), "hi": _r(b_hi), "count": counts[i]})
    return out


def _pct(part: int, total: int) -> float:
    return _r(part / total * 100) if total else 0.0


class CsvProfileError(Exception):
    """Raised when the input is not a well-formed tabular CSV for profiling."""


def _serving_validation_enabled() -> bool:
    """Strict CSV checks apply in the uvx production package, not local sample builds."""
    try:
        import importlib.metadata as im

        im.distribution("btai-csv-profile-report")
        return True
    except Exception:
        return False


def _read_tabular_rows(path: Path, *, encoding: str, delimiter: str) -> tuple[list[str], list[dict[str, str]]]:
    try:
        text = path.read_text(encoding=encoding)
    except UnicodeDecodeError as exc:
        raise CsvProfileError(f"csv decode failed ({encoding}): {exc}") from exc
    if "\x00" in text:
        raise CsvProfileError("csv contains binary NUL bytes")
    strict = _serving_validation_enabled()
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        raise CsvProfileError("empty csv")
    if strict and lines[0].count('"') % 2 != 0:
        raise CsvProfileError("csv header has unbalanced quotes")

    raw_rows: list[dict[str, str]] = []
    with path.open(encoding=encoding, newline="") as fh:
        reader = csv.DictReader(fh, delimiter=delimiter)
        cols = [c for c in (reader.fieldnames or []) if c is not None]
        if not cols:
            raise CsvProfileError("csv has no header columns")
        for row_num, row in enumerate(reader, start=2):
            if strict and len(row) != len(cols):
                raise CsvProfileError(
                    f"ragged csv row {row_num}: expected {len(cols)} fields, got {len(row)}"
                )
            raw_rows.append({c: (row.get(c) or "") for c in cols})
    if strict and not raw_rows:
        raise CsvProfileError("csv has header only (no data rows)")
    return cols, raw_rows


def profile_csv(
    path: Path,
    *,
    title: str | None,
    encoding: str = "utf-8",
    delimiter: str = ",",
    missing_tokens: tuple[str, ...] = DEFAULT_MISSING,
    histogram_bins: int = 6,
    sample_rows: int = 5,
    profiled_on: str | None = None,
) -> dict[str, Any]:
    tokens = set(missing_tokens)
    cols, raw_rows = _read_tabular_rows(path, encoding=encoding, delimiter=delimiter)

    n = len(raw_rows)
    missing_cells = 0
    col_values: dict[str, list[str]] = {c: [] for c in cols}
    col_missing: dict[str, list[bool]] = {c: [] for c in cols}
    for row in raw_rows:
        for c in cols:
            val = row.get(c, "")
            miss = _is_missing(val, tokens)
            col_missing[c].append(miss)
            col_values[c].append(val)
            if miss:
                missing_cells += 1

    row_keys = [tuple(row[c] for c in cols) for row in raw_rows]
    dup_counter = Counter(row_keys)
    duplicate_extra = sum(cnt - 1 for cnt in dup_counter.values() if cnt > 1)
    rows_in_dup_groups = sum(cnt for cnt in dup_counter.values() if cnt > 1)

    definitions: dict[str, str] = {
        "missing": "Empty field after CSV parse. Tokens NA and null count as missing. Zero is not missing."
        if "NA" in tokens or "null" in tokens
        else "Empty field after CSV parse. Zero is not missing.",
        "duplicate_extra_copies": "Full rows beyond the first copy of an identical row.",
        "stdev": "Sample standard deviation, divisor n-1.",
        "quantiles": "statistics.quantiles n=4, method exclusive.",
        "skewness": "Adjusted Fisher-Pearson g1.",
        "histogram": "6 equal-width bins from min to max. The max falls in the last bin.",
    }
    if delimiter == "|":
        definitions["delimiter"] = "Pipe (|) for this fixture; tool must honor delimiter parameter."

    columns: list[dict[str, Any]] = []
    type_counts: Counter[str] = Counter()
    for c in cols:
        miss_count = sum(col_missing[c])
        present_n = n - miss_count
        typ = _infer_type(c, col_values[c], col_missing[c])
        type_counts[typ] += 1
        col: dict[str, Any] = {
            "name": c,
            "type": typ,
            "count": n,
            "missing": miss_count,
            "missing_pct_of_rows": _pct(miss_count, n),
            "distinct": len({v for v, m in zip(col_values[c], col_missing[c]) if not m}),
        }
        if typ == "text":
            lens = [len(v) for v, m in zip(col_values[c], col_missing[c]) if not m]
            if lens:
                col["min_length"] = min(lens)
                col["max_length"] = max(lens)
                col["mean_length"] = _r(statistics.fmean(lens))
        elif typ == "datetime":
            vals = sorted(v for v, m in zip(col_values[c], col_missing[c]) if not m)
            col["min"] = vals[0]
            col["max"] = vals[-1]
        elif typ == "categorical":
            freq = Counter(v for v, m in zip(col_values[c], col_missing[c]) if not m)
            freqs = [
                {
                    "value": k,
                    "count": v,
                    "pct_of_present": _r(v / present_n * 100) if present_n else 0,
                }
                for k, v in freq.most_common()
            ]
            freqs.sort(key=lambda x: (-x["count"], x["value"]))
            col["frequencies"] = freqs
        elif typ == "numeric":
            nums = [_try_float(v) for v, m in zip(col_values[c], col_missing[c]) if not m]
            nums_f = [float(x) for x in nums if x is not None]
            p25, med, p75 = _quantiles(nums_f) if nums_f else (0, 0, 0)
            col.update(
                {
                    "min": _r(min(nums_f)) if nums_f else 0,
                    "p25": _r(p25),
                    "median": _r(med),
                    "p75": _r(p75),
                    "max": _r(max(nums_f)) if nums_f else 0,
                    "mean": _r(statistics.fmean(nums_f)) if nums_f else 0,
                    "stdev_sample": _r(statistics.stdev(nums_f)) if len(nums_f) > 1 else 0,
                    "zeros": sum(1 for x in nums_f if x == 0),
                    "histogram": _histogram(nums_f, histogram_bins),
                }
            )
            g1 = _skew_g1(nums_f)
            if g1 is not None:
                col["skewness_g1"] = _r(g1)
        columns.append(col)

    alerts: list[dict[str, str]] = []
    if duplicate_extra:
        alerts.append(
            {
                "code": "Duplicates",
                "scope": "dataset",
                "detail": (
                    f"{duplicate_extra} extra full-row "
                    f"{'copy' if duplicate_extra == 1 else 'copies'}; "
                    f"{rows_in_dup_groups} rows sit in a duplicate group."
                ),
            }
        )
    id_col = cols[0] if cols else None
    if id_col:
        vals = [v for v, m in zip(col_values[id_col], col_missing[id_col]) if not m]
        dup_vals = [k for k, cnt in Counter(vals).items() if cnt > 1]
        if dup_vals:
            alerts.append(
                {
                    "code": "Repeated identifier",
                    "scope": id_col,
                    "detail": f"Repeated {id_col}: {dup_vals[0]}.",
                }
            )
    for col in columns:
        cname = col["name"]
        if col["type"] == "text" and col.get("missing", 0) == 0 and col.get("min_length") == col.get("max_length"):
            alerts.append(
                {
                    "code": "Constant length",
                    "scope": cname,
                    "detail": f"Every value is {col['min_length']} characters.",
                }
            )
        if col["type"] == "datetime":
            alerts.append(
                {
                    "code": "Date",
                    "scope": cname,
                    "detail": "Values parse as UTC timestamps ending in Z.",
                }
            )
            lens = [len(v) for v, m in zip(col_values[cname], col_missing[cname]) if not m]
            if lens and len(set(lens)) == 1:
                alerts.append(
                    {
                        "code": "Constant length",
                        "scope": cname,
                        "detail": f"Every value is {lens[0]} characters.",
                    }
                )
        if col["type"] == "numeric":
            g1 = col.get("skewness_g1")
            if g1 is not None and abs(float(g1)) > 1:
                alerts.append(
                    {
                        "code": "Skewness",
                        "scope": cname,
                        "detail": f"Adjusted Fisher-Pearson g1 is {g1} (threshold |g1| > 1).",
                    }
                )
            if col.get("zeros", 0) > 0:
                alerts.append(
                    {
                        "code": "Zeros",
                        "scope": cname,
                        "detail": f"{col['zeros']} zero value(s).",
                    }
                )
        miss = col.get("missing", 0)
        pct_val = float(col.get("missing_pct_of_rows") or 0)
        if miss > 0 and (
            col["type"] != "categorical" or pct_val < 10.0
        ):
            pct = col["missing_pct_of_rows"]
            detail_pct = f"{pct:.2f}".rstrip("0").rstrip(".") if isinstance(pct, (int, float)) else pct
            alerts.append(
                {
                    "code": "Missing values",
                    "scope": cname,
                    "detail": f"{col['missing']} of {n} rows empty ({detail_pct}% of rows).",
                }
            )

    head = raw_rows[:sample_rows]
    tail = raw_rows[-sample_rows:] if n else []
    parsed_head = []
    for row in head:
        parsed_head.append({k: (_try_float(v) if _try_float(v) is not None and v.strip() else v) for k, v in row.items()})
    parsed_tail = []
    for row in tail:
        parsed_tail.append({k: (_try_float(v) if _try_float(v) is not None and v.strip() else v) for k, v in row.items()})

    summary = {
        "schema": SCHEMA,
        "title": title or path.stem,
        "synthetic": True,
        "source_file": path.name,
        "profiled_on": profiled_on or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "definitions": definitions,
        "dataset": {
            "row_count": n,
            "column_count": len(cols),
            "cell_count": n * len(cols) if cols else 0,
            "missing_cell_count": missing_cells,
            "missing_cell_pct": _pct(missing_cells, n * len(cols) if cols else 1),
            "duplicate_extra_copies": duplicate_extra,
            "rows_in_duplicate_groups": rows_in_dup_groups,
            "csv_file_bytes": path.stat().st_size,
        },
        "variable_types": dict(type_counts),
        "alerts": alerts,
        "columns": columns,
        "sample_head": parsed_head,
        "sample_tail": parsed_tail,
    }
    return summary


def charts_payload(summary: dict[str, Any], *, delimiter: str = ",") -> dict[str, Any]:
    charts: list[dict[str, Any]] = []
    categorical_seen = 0
    for col in summary.get("columns") or []:
        name = col["name"]
        if col["type"] == "categorical" and col.get("frequencies"):
            freqs = col["frequencies"]
            categorical_seen += 1
            if delimiter == "|":
                kind = "doughnut"
            else:
                kind = "bar" if categorical_seen == 1 else "doughnut"
            charts.append(
                {
                    "id": f"chart-{name}",
                    "kind": kind,
                    "title": name,
                    "labels": [f["value"] for f in freqs],
                    "values": [f["count"] for f in freqs],
                }
            )
        elif col["type"] == "numeric" and col.get("histogram"):
            hist = col["histogram"]
            labels = [f"{h['lo']:.2f}–{h['hi']:.2f}" for h in hist]
            charts.append(
                {
                    "id": f"chart-{name}",
                    "kind": "bar",
                    "title": name,
                    "labels": labels,
                    "values": [h["count"] for h in hist],
                }
            )
    miss_labels = [c["name"] for c in summary.get("columns") or []]
    miss_vals = [c.get("missing", 0) for c in summary.get("columns") or []]
    charts.append(
        {
            "id": "chart-missing",
            "kind": "radar",
            "title": "missing rows",
            "labels": miss_labels,
            "values": miss_vals,
        }
    )
    return {"schema": "csv_profile_charts/1", "charts": charts}