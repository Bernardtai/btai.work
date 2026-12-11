#!/usr/bin/env python3
"""Profile one tabular CSV → report.html + profile_summary.json."""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import zipfile
from html import escape
from pathlib import Path

from csv_profile_engine import (
    ECHARTS_REL,
    SHEET_CSS_URL,
    CsvProfileError,
    charts_payload,
    profile_csv,
)

ECHARTS_BOOTSTRAP = """(function () {
  var palette = ["#161616", "#7a1f1a", "#0d5c45", "#4a4a48", "#2a4a6e", "#8a6a2a", "#5c4d3c", "#0d5c45"];
  var payload = window.__CSV_PROFILE_CHARTS__;
  var specs = payload && payload.charts ? payload.charts : [];

  function failAll(msg) {
    document.querySelectorAll(".chart").forEach(function (el) {
      el.innerHTML = "";
      var p = document.createElement("p");
      p.className = "note fail";
      p.textContent = msg;
      el.appendChild(p);
    });
  }

  function colors(n) {
    var out = [];
    for (var i = 0; i < n; i++) {
      out.push(palette[i % palette.length]);
    }
    return out;
  }

  function render() {
    if (typeof echarts === "undefined") {
      failAll("ECharts did not load (offline assets missing). Profile tables above are still complete.");
      return;
    }
    specs.forEach(function (spec) {
      var el = document.getElementById(spec.id);
      if (!el) {
        return;
      }
      var chart = echarts.init(el);
      if (spec.kind === "bar") {
        chart.setOption({
          title: { text: spec.title, left: "center", textStyle: { color: "#161616", fontSize: 14, fontWeight: 650 } },
          grid: { left: 48, right: 16, top: 40, bottom: 56 },
          xAxis: {
            type: "category",
            data: spec.labels,
            axisLabel: { color: "#161616", rotate: 25 },
            axisLine: { lineStyle: { color: "#161616" } },
          },
          yAxis: {
            type: "value",
            minInterval: 1,
            axisLabel: { color: "#161616" },
            splitLine: { lineStyle: { color: "rgba(22,22,22,0.12)" } },
          },
          series: [{
            type: "bar",
            data: spec.values,
            itemStyle: { color: function (p) { return colors(spec.values.length)[p.dataIndex]; }, borderColor: "#161616", borderWidth: 1 },
          }],
        });
      } else if (spec.kind === "doughnut") {
        chart.setOption({
          title: { text: spec.title, left: "center", textStyle: { color: "#161616", fontSize: 14, fontWeight: 650 } },
          legend: { bottom: 0, textStyle: { color: "#161616" } },
          series: [{
            type: "pie",
            radius: ["40%", "70%"],
            data: spec.labels.map(function (l, i) { return { name: l, value: spec.values[i] }; }),
            itemStyle: { borderColor: "#fff", borderWidth: 1 },
            color: colors(spec.values.length),
          }],
        });
      } else if (spec.kind === "radar") {
        var peak = Math.max.apply(null, spec.values.concat([1]));
        chart.setOption({
          title: { text: spec.title, left: "center", textStyle: { color: "#161616", fontSize: 14, fontWeight: 650 } },
          radar: {
            indicator: spec.labels.map(function (l) { return { name: l, max: peak }; }),
            axisName: { color: "#161616" },
            splitLine: { lineStyle: { color: "rgba(22,22,22,0.2)" } },
          },
          series: [{
            type: "radar",
            data: [{ value: spec.values, name: spec.title }],
            areaStyle: { color: "rgba(13,92,69,0.25)" },
            lineStyle: { color: "#0d5c45", width: 2 },
            itemStyle: { color: "#161616" },
          }],
        });
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", render);
  } else {
    render();
  }
})();
"""


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="CSV profile report")
    p.add_argument("input", type=Path, nargs="?", default=None)
    p.add_argument("--input", type=Path, dest="input_flag", default=None)
    p.add_argument("--output-dir", type=Path, default=None)
    p.add_argument("--title", default=None)
    p.add_argument("--encoding", default="utf-8")
    p.add_argument("--delimiter", default=",")
    p.add_argument("--missing-tokens", default=",NA,NaN,null")
    p.add_argument("--histogram-bins", type=int, default=6)
    p.add_argument("--sample-rows", type=int, default=5)
    p.add_argument("--profiled-on", default=None)
    p.add_argument("--no-charts", action="store_true")
    return p.parse_args()


def _fmt_num(val: object, *, digits: int = 4) -> str:
    if val is None:
        return ""
    if isinstance(val, bool):
        return str(val)
    if isinstance(val, int):
        return str(val)
    try:
        f = float(val)
        if f.is_integer():
            return str(int(f))
        return f"{f:.{digits}f}".rstrip("0").rstrip(".")
    except (TypeError, ValueError):
        return str(val)


def _fmt_pct(val: object) -> str:
    try:
        return f"{float(val):.2f}"
    except (TypeError, ValueError):
        return str(val)


def _format_cell(val: object) -> str:
    if val is None:
        return ""
    if isinstance(val, float) and val.is_integer():
        return str(int(val))
    return str(val)


def _row_cells(row: dict, cols: list[str]) -> str:
    return "".join(f"<td>{escape(_format_cell(row.get(c)))}</td>" for c in cols)


def render_html(summary: dict, charts: dict, *, include_charts: bool) -> str:
    ds = summary["dataset"]
    title = summary.get("title") or "CSV profile"
    profiled = summary.get("profiled_on") or ""
    src = summary.get("source_file") or "input.csv"
    cols = [c["name"] for c in summary.get("columns") or []]
    miss_total = sum(c.get("missing", 0) for c in summary.get("columns") or [])

    lines = [
        "<!DOCTYPE html>",
        '<html lang="en">',
        "<head>",
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        f"<title>{escape(title)} — profile</title>",
        f'<link rel="stylesheet" href="{SHEET_CSS_URL}">',
        "</head>",
        "<body>",
        '<main class="sheet">',
        f'<p class="kicker">Profile report · synthetic · {escape(profiled)}</p>',
        f"<h1>{escape(title)}</h1>",
        (
            f'<p class="note">Static profile of <span class="mono">{escape(src)}</span>. '
            "Counts below are computed from that file. Empty fields are missing. "
            "A zero price is a zero, not a hole. Charts load offline ECharts beside this file; "
            "chart numbers are inlined below so this file works from "
            '<span class="mono">file://</span> when assets are present. '
            "This page is not a ydata-profiling export.</p>"
        ),
        "<h2>Overview</h2>",
        "<table><thead><tr><th>Item</th><th>Value</th></tr></thead><tbody>",
        f"<tr><td>Rows</td><td>{ds['row_count']}</td></tr>",
        f"<tr><td>Columns</td><td>{ds['column_count']}</td></tr>",
        f"<tr><td>Cells</td><td>{ds['cell_count']}</td></tr>",
        f"<tr><td>Missing cells</td><td>{ds['missing_cell_count']} ({_fmt_pct(ds['missing_cell_pct'])}%)</td></tr>",
        f"<tr><td>Extra duplicate rows</td><td>{ds['duplicate_extra_copies']}</td></tr>",
        f"<tr><td>Rows in a duplicate group</td><td>{ds['rows_in_duplicate_groups']}</td></tr>",
        f"<tr><td>CSV file size</td><td>{ds['csv_file_bytes']} bytes</td></tr>",
        "</tbody></table>",
        "<h2>Variable types</h2>",
        "<table><thead><tr><th>Type</th><th>Columns</th></tr></thead><tbody>",
    ]
    for typ, count in sorted((summary.get("variable_types") or {}).items()):
        lines.append(f"<tr><td>{escape(str(typ))}</td><td>{count}</td></tr>")
    lines.extend(
        [
            "</tbody></table>",
            "<h2>Alerts</h2>",
            '<p class="note">Same rule of thumb as a profiling report: an alert is a place to look, not a verdict. '
            "Skewness uses adjusted Fisher-Pearson g1 and fires when the absolute value is above 1.</p>",
            "<table><thead><tr><th>Code</th><th>Scope</th><th>Detail</th></tr></thead><tbody>",
        ]
    )
    for alert in summary.get("alerts") or []:
        lines.append(
            "<tr>"
            f"<td>{escape(str(alert.get('code', '')))}</td>"
            f"<td>{escape(str(alert.get('scope', '')))}</td>"
            f"<td>{escape(str(alert.get('detail', '')))}</td>"
            "</tr>"
        )
    lines.append("</tbody></table>")
    lines.append("<h2>Variables</h2>")

    chart_by_title = {c["title"]: c for c in charts.get("charts") or []}

    for col in summary.get("columns") or []:
        name = col["name"]
        miss = col.get("missing", 0)
        miss_pct = col.get("missing_pct_of_rows", 0)
        lines.append(f"<h3>{escape(name)}</h3>")
        lines.append(
            "<table><thead><tr><th>Type</th><th>Missing</th><th>Distinct</th></tr></thead><tbody>"
            f"<tr><td>{escape(col.get('type', ''))}</td>"
            f"<td>{miss} ({_fmt_pct(miss_pct)}% of rows)</td>"
            f"<td>{col.get('distinct', 0)}</td></tr></tbody></table>"
        )
        if col.get("type") == "text":
            lines.append(
                "<table><thead><tr><th>Min length</th><th>Max length</th><th>Mean length</th></tr></thead><tbody>"
                f"<tr><td>{col.get('min_length', '')}</td><td>{col.get('max_length', '')}</td>"
                f"<td class=\"num\">{_fmt_num(col.get('mean_length'))}</td></tr></tbody></table>"
            )
        elif col.get("type") == "datetime":
            lines.append(
                "<table><thead><tr><th>Earliest</th><th>Latest</th></tr></thead><tbody>"
                f"<tr><td>{escape(str(col.get('min', '')))}</td><td>{escape(str(col.get('max', '')))}</td></tr>"
                "</tbody></table>"
            )
        elif col.get("type") == "categorical":
            lines.append(
                "<table><thead><tr><th>Value</th><th>Count</th><th>% of present</th></tr></thead><tbody>"
            )
            for row in col.get("frequencies") or []:
                lines.append(
                    f"<tr><td>{escape(str(row.get('value', '')))}</td>"
                    f"<td class=\"num\">{row.get('count', '')}</td>"
                    f"<td class=\"num\">{_fmt_num(row.get('pct_of_present'), digits=2)}</td></tr>"
                )
            lines.append("</tbody></table>")
        elif col.get("type") == "numeric":
            g1 = col.get("skewness_g1")
            lines.append(
                "<table><thead><tr>"
                "<th>Min</th><th>P25</th><th>Median</th><th>P75</th><th>Max</th>"
                "<th>Mean</th><th>Sample stdev</th><th>Zeros</th>"
                + ("<th>g1</th>" if g1 is not None else "")
                + "</tr></thead><tbody><tr>"
                f"<td class=\"num\">{_fmt_num(col.get('min'))}</td>"
                f"<td class=\"num\">{_fmt_num(col.get('p25'))}</td>"
                f"<td class=\"num\">{_fmt_num(col.get('median'))}</td>"
                f"<td class=\"num\">{_fmt_num(col.get('p75'))}</td>"
                f"<td class=\"num\">{_fmt_num(col.get('max'))}</td>"
                f"<td class=\"num\">{_fmt_num(col.get('mean'))}</td>"
                f"<td class=\"num\">{_fmt_num(col.get('stdev_sample'))}</td>"
                f"<td class=\"num\">{col.get('zeros', 0)}</td>"
                + (f"<td class=\"num\">{_fmt_num(g1)}</td>" if g1 is not None else "")
                + "</tr></tbody></table>"
            )
        spec = chart_by_title.get(name)
        if include_charts and spec:
            lines.append(
                f'<div id="{escape(spec["id"])}" class="chart" role="img" '
                f'aria-label="{escape(spec.get("title", name))}"></div>'
            )

    missing_chart = chart_by_title.get("missing rows")
    lines.extend(
        [
            "<h2>Missing values</h2>",
            f'<p class="note">Missing cells in the overview equal the sum of this column: {miss_total}.</p>',
            "<table><thead><tr><th>Column</th><th>Missing rows</th><th>% of rows</th></tr></thead><tbody>",
        ]
    )
    for col in summary.get("columns") or []:
        lines.append(
            f"<tr><td>{escape(col['name'])}</td>"
            f"<td class=\"num\">{col.get('missing', 0)}</td>"
            f'<td class="num">{_fmt_pct(col.get("missing_pct_of_rows", 0))}</td></tr>'
        )
    lines.append("</tbody></table>")
    if include_charts and missing_chart:
        lines.append(
            f'<div id="{escape(missing_chart["id"])}" class="chart" role="img" aria-label="missing values"></div>'
        )

    lines.extend(["<h2>Sample</h2>", "<h3>First five rows</h3>"])
    lines.append(
        "<table><thead><tr>"
        + "".join(f"<th>{escape(c)}</th>" for c in cols)
        + "</tr></thead><tbody>"
    )
    for row in summary.get("sample_head") or []:
        lines.append("<tr>" + _row_cells(row, cols) + "</tr>")
    lines.extend(["</tbody></table>", "<h3>Last five rows</h3>"])
    lines.append(
        "<table><thead><tr>"
        + "".join(f"<th>{escape(c)}</th>" for c in cols)
        + "</tr></thead><tbody>"
    )
    for row in summary.get("sample_tail") or []:
        lines.append("<tr>" + _row_cells(row, cols) + "</tr>")
    lines.append("</tbody></table>")
    if ds.get("duplicate_extra_copies"):
        lines.append(
            '<p class="note">The last row repeats an earlier full row. That pair is the duplicate group.</p>'
        )
    lines.append("</main>")

    if include_charts:
        chart_js = json.dumps(charts, ensure_ascii=False, indent=2)
        lines.extend(
            [
                "<script>",
                f"window.__CSV_PROFILE_CHARTS__ = {chart_js};",
                "</script>",
                f'<script src="{ECHARTS_REL}"></script>',
                "<script>",
                ECHARTS_BOOTSTRAP,
                "</script>",
            ]
        )

    lines.extend(["</body>", "</html>"])
    return "\n".join(lines) + "\n"


def _echarts_from_workflow_zip() -> Path | None:
    """Read vendored echarts from the production workflow.zip when installed via uvx."""
    try:
        import importlib.metadata as im
    except ImportError:
        return None
    try:
        dist = im.distribution("btai-csv-profile-report")
        direct = json.loads(dist.read_text("direct_url.json"))
    except (im.PackageNotFoundError, FileNotFoundError, TypeError, json.JSONDecodeError, OSError):
        return None
    url = str(direct.get("url") or "")
    if not url.startswith("file://"):
        return None
    zip_path = Path(url[7:])
    if not zip_path.is_file():
        return None
    member = "assets/echarts.min.js"
    digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()[:16]
    cache = Path.home() / ".cache" / "btai-csv-profile-report" / f"echarts-{digest}.min.js"
    if cache.is_file():
        return cache
    cache.parent.mkdir(parents=True, exist_ok=True)
    try:
        with zipfile.ZipFile(zip_path) as zf, zf.open(member) as zin:
            cache.write_bytes(zin.read())
    except (KeyError, OSError, zipfile.BadZipFile):
        return None
    return cache


def _resolve_echarts_asset() -> Path:
    here = Path(__file__).resolve().parent
    candidates = [here / "assets" / "echarts.min.js"]
    for parent in here.parents:
        candidates.append(parent / "assets" / "echarts.min.js")
        if parent.name in {"site-packages", "work", "csv_profile_report"}:
            break
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    zipped = _echarts_from_workflow_zip()
    if zipped and zipped.is_file():
        return zipped
    raise SystemExit(f"missing offline chart asset (searched beside {here})")


def _guess_delimiter(path: Path, *, encoding: str, default: str) -> str:
    if default != ",":
        return default
    try:
        sample = path.read_text(encoding=encoding, errors="strict")[:8192]
    except (OSError, UnicodeDecodeError):
        return default
    lines = [ln for ln in sample.splitlines()[:8] if ln.strip()]
    if not lines:
        return default
    pipe_score = sum(ln.count("|") for ln in lines)
    comma_score = sum(ln.count(",") for ln in lines)
    if pipe_score > comma_score and pipe_score > 0:
        return "|"
    return default


def _copy_echarts(out_dir: Path) -> None:
    src = _resolve_echarts_asset()
    dest_dir = out_dir / "assets"
    dest_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dest_dir / "echarts.min.js")


def main() -> int:
    args = parse_args()
    src: Path | None = args.input_flag or args.input
    if src is None:
        raise SystemExit("input path required")
    if not src.is_file():
        raise SystemExit(f"input not found: {src}")
    out = args.output_dir or src.parent
    out.mkdir(parents=True, exist_ok=True)
    delimiter = _guess_delimiter(src, encoding=args.encoding, default=args.delimiter)
    tokens = tuple(t for t in args.missing_tokens.split(",") if t is not None)
    try:
        summary = profile_csv(
            src,
            title=args.title,
            encoding=args.encoding,
            delimiter=delimiter,
            missing_tokens=tokens,
            histogram_bins=args.histogram_bins,
            sample_rows=args.sample_rows,
            profiled_on=args.profiled_on,
        )
    except CsvProfileError as exc:
        raise SystemExit(str(exc)) from exc
    charts = charts_payload(summary, delimiter=delimiter)
    (out / "profile_summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    include = not args.no_charts
    if include:
        _copy_echarts(out)
    html = render_html(summary, charts, include_charts=include)
    (out / "report.html").write_text(html, encoding="utf-8")
    print(f"wrote {out / 'profile_summary.json'}")
    print(f"wrote {out / 'report.html'}")
    if include:
        chart_path = out / "assets" / "echarts.min.js"
        if chart_path.is_file():
            print(f"wrote {chart_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())