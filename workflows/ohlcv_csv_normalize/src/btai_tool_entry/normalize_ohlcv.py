#!/usr/bin/env python3
"""Normalize OHLCV CSV to UTC candles and gap/reject reports (stdlib only)."""
from __future__ import annotations

import argparse
import csv
import html
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

OHLCV = ["open", "high", "low", "close", "volume"]

CHART_CDN_URL = "https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js"

CHART_RENDER_SCRIPT = """\
(function () {
  var payload = window.__OHLCV_GAP_CHART__;
  var el = document.getElementById("chart-close");
  if (!el || !payload) return;
  var absent = payload.absent_markers || [];
  function showFail(msg) {
    var wrap = el.parentNode;
    if (wrap) wrap.innerHTML = '<p class="note fail">' + msg + '</p>';
  }
  function render() {
    if (typeof Chart === "undefined") {
      showFail("Chart.js 未載入（CDN 被擋或離線）。缺 bar 表與 gaps.csv 仍完整。");
      return;
    }
    new Chart(el, {
      type: "line",
      data: {
        labels: payload.times,
        datasets: [{
          label: payload.title,
          data: payload.closes,
          borderColor: "#161616",
          backgroundColor: "rgba(22,22,22,0.06)",
          tension: 0.12,
          pointRadius: 0,
          fill: false
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { maxRotation: 45, minRotation: 35, font: { size: 9 } } },
          y: { scale: true }
        }
      },
      plugins: [{
        id: "absentMarkLines",
        afterDraw: function (chart) {
          if (!absent.length) return;
          var labels = chart.data.labels;
          var xScale = chart.scales.x;
          var yScale = chart.scales.y;
          var ctx = chart.ctx;
          function bracketX(iso) {
            var idx = labels.indexOf(iso);
            if (idx >= 0) return xScale.getPixelForValue(idx);
            var prev = -1, next = -1;
            for (var i = 0; i < labels.length; i++) {
              if (labels[i] < iso) prev = i;
              if (labels[i] > iso && next < 0) { next = i; break; }
            }
            if (prev < 0 || next < 0) return null;
            return (xScale.getPixelForValue(prev) + xScale.getPixelForValue(next)) / 2;
          }
          ctx.save();
          ctx.strokeStyle = "#7a1f1a";
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          absent.forEach(function (label) {
            var x = bracketX(label);
            if (x === null) return;
            ctx.beginPath();
            ctx.moveTo(x, yScale.top);
            ctx.lineTo(x, yScale.bottom);
            ctx.stroke();
          });
          ctx.restore();
        }
      }]
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", render);
  else render();
})();
"""

ALIASES: dict[str, list[str]] = {
    "open": ["open", "o"],
    "high": ["high", "h"],
    "low": ["low", "l"],
    "close": ["close", "c"],
    "volume": ["volume", "v"],
}

TIME_ALIASES = ["timestamp", "time", "datetime", "date", "open_time", "opening_time"]

CANDLES_HEADER = [
    "symbol",
    "interval",
    "open_time_utc",
    "open",
    "high",
    "low",
    "close",
    "volume",
]

GAPS_HEADER = [
    "symbol",
    "interval",
    "missing_open_time_utc",
    "reason",
    "source_open",
    "source_high",
    "source_low",
    "source_close",
]


def pick_col(fieldnames: list[str], aliases: list[str]) -> str | None:
    lower = {c.lower().strip(): c for c in fieldnames}
    for a in aliases:
        key = a.lower().strip()
        if key in lower:
            return lower[key]
    return None


def parse_interval(value: str) -> timedelta:
    value = value.strip().lower()
    if len(value) < 2:
        raise ValueError("unsupported interval: " + value)
    n = int(value[:-1])
    unit = value[-1]
    if unit == "m":
        return timedelta(minutes=n)
    if unit == "h":
        return timedelta(hours=n)
    if unit == "d":
        return timedelta(days=n)
    if unit == "w":
        return timedelta(weeks=n)
    raise ValueError("unsupported interval: " + value)


def parse_timestamp(raw: str) -> datetime | None:
    raw = raw.strip()
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def format_utc_z(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def try_float(raw: str) -> float | None:
    raw = raw.strip()
    if not raw:
        return None
    try:
        return float(raw)
    except ValueError:
        return None


def fmt_price(x: float) -> str:
    return f"{x:.2f}"


def fmt_volume(x: float) -> str:
    if abs(x - round(x)) < 1e-9:
        return str(int(round(x)))
    return str(x)


def read_input_csv(path: Path, delimiter: str) -> tuple[list[str], list[dict[str, str]]]:
    text = path.read_bytes()
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            raw = text.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        raw = text.decode("utf-8", errors="replace")
    reader = csv.DictReader(raw.splitlines(), delimiter=delimiter)
    if not reader.fieldnames:
        return [], []
    headers = list(reader.fieldnames)
    rows: list[dict[str, str]] = []
    for row in reader:
        rows.append({k: (v if v is not None else "") for k, v in row.items()})
    return headers, rows


def iter_grid(start: datetime, end: datetime, step: timedelta):
    t = start
    while t <= end:
        yield t
        t += step


def _source_tz_examples(rows: list[dict[str, str]], time_col: str) -> list[str]:
    seen: list[str] = []
    for row in rows:
        raw = row.get(time_col, "").strip()
        if not raw:
            continue
        m = re.search(r"([+-]\d{2}:\d{2})$", raw)
        if m and m.group(1) not in seen:
            seen.append(m.group(1))
    return seen


def _input_timestamps_all_utc_z(rows: list[dict[str, str]], time_col: str) -> bool:
    stamps = [row.get(time_col, "").strip() for row in rows if row.get(time_col, "").strip()]
    return bool(stamps) and all(s.endswith("Z") and "+" not in s[:-1] for s in stamps)


def write_normalize_summary(
    path: Path,
    *,
    source_file: str,
    symbol: str,
    market: str,
    interval: str,
    rows_data: int,
    time_col: str,
    colmap: dict[str, str],
    tz_examples: list[str],
    candles_rows: int,
    gap_rows: list[dict[str, str]],
    expected_bars: int,
    all_utc_z: bool,
) -> None:
    absent_count = sum(1 for g in gap_rows if g["reason"] == "absent")
    rejected_count = sum(1 for g in gap_rows if g["reason"] == "rejected_high_below_low")
    column_map_inferred = {time_col: time_col, **{k: colmap[k] for k in OHLCV}}

    input_block: dict[str, object] = {
        "rows_data": rows_data,
        "inferred_time_column": time_col,
        "column_map_inferred": column_map_inferred,
    }
    if all_utc_z:
        input_block["timestamp_note"] = (
            "Already UTC with Z; pass-through after column rename to open_time_utc."
        )
    elif tz_examples:
        input_block["source_timezone_examples"] = tz_examples

    doc = {
        "schema": "ohlcv_normalize_summary/1",
        "synthetic": True,
        "source_file": source_file,
        "normalized_on": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "symbol": symbol,
        "market": market,
        "interval": interval,
        "definitions": {
            "open_time_utc": "Bar open instant in UTC, ISO-8601 with Z suffix.",
            "expected_bars": (
                "Inclusive grid from first to last written open_time_utc at declared interval."
            ),
            "absent": (
                "Grid slot with no row in candles.csv and no reject occupying that open_time_utc."
            ),
            "rejected_high_below_low": (
                "Source row failed OHLC sanity (high < low); listed in gaps.csv only."
            ),
        },
        "input": input_block,
        "output": {
            "candles_rows": candles_rows,
            "gaps_rows": len(gap_rows),
            "expected_bars": expected_bars,
            "absent_count": absent_count,
            "rejected_count": rejected_count,
            "sorted_by": "open_time_utc ascending",
            "candles_columns": list(CANDLES_HEADER),
            **({"gaps_columns": list(GAPS_HEADER)} if not gap_rows else {}),
        },
        "gaps_preview": [
            {
                "missing_open_time_utc": g["missing_open_time_utc"],
                "reason": g["reason"],
            }
            for g in gap_rows
        ],
        "artifacts": [
            "candles.csv",
            "gaps.csv",
            "gaps.html",
            "normalize_summary.json",
        ],
    }
    if not gap_rows:
        doc["definitions"] = {
            "open_time_utc": doc["definitions"]["open_time_utc"],
            "expected_bars": doc["definitions"]["expected_bars"],
        }
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_gaps_html(
    path: Path,
    *,
    symbol: str,
    market: str,
    interval: str,
    source_file: str,
    candles: list[dict[str, str]],
    gap_rows: list[dict[str, str]],
    expected_bars: int,
    chart_cdn_url: str = CHART_CDN_URL,
) -> None:
    times = [c["open_time_utc"] for c in candles]
    closes = [round(float(c["close"]), 2) for c in candles]
    absent_markers = [g["missing_open_time_utc"] for g in gap_rows if g["reason"] == "absent"]
    rejects = [g for g in gap_rows if g["reason"] == "rejected_high_below_low"]

    def esc(s: str) -> str:
        return html.escape(s, quote=True)

    market_label = f" · {esc(market)}" if market else ""
    written = len(candles)
    not_written = len(gap_rows)

    reject_block = ""
    if rejects:
        r = rejects[0]
        reject_block = f"""<div class="rejected">
<p><strong>拒收</strong>（未畫入折線）：<span class="mono">{esc(r['missing_open_time_utc'])}</span>
— high {esc(r.get('source_high', ''))} 低於 low {esc(r.get('source_low', ''))}
（來源列在 <span class="mono">{esc(source_file)}</span>，open {esc(r.get('source_open', ''))}，close {esc(r.get('source_close', ''))}）。</p>
</div>"""

    if gap_rows:
        gap_table_rows = []
        for g in gap_rows:
            gap_table_rows.append(
                "<tr>"
                f"<td>{esc(symbol)}</td>"
                f"<td>{esc(interval)}</td>"
                f'<td class="mono">{esc(g["missing_open_time_utc"])}</td>'
                f"<td>{esc(g['reason'])}</td>"
                f"<td>{esc(g.get('source_open', ''))}</td>"
                f"<td>{esc(g.get('source_high', ''))}</td>"
                f"<td>{esc(g.get('source_low', ''))}</td>"
                f"<td>{esc(g.get('source_close', ''))}</td>"
                "</tr>"
            )
        gap_section = f"""<h2>缺 bar 與拒收清單</h2>
<table><thead><tr><th>symbol</th><th>interval</th><th>missing_open_time_utc</th><th>reason</th><th>source_open</th><th>source_high</th><th>source_low</th><th>source_close</th></tr></thead><tbody>
{"".join(gap_table_rows)}
</tbody></table>"""
        if market:
            gap_section += (
                f'<p class="note">價格為虛構合成走勢，不是即時報價。'
                f'市場標籤 <span class="mono">{esc(market)}</span> 僅供報告辨識。'
                f'機器摘要見 <span class="mono">normalize_summary.json</span>。</p>'
            )
    else:
        gap_section = """<h2>缺 bar 與拒收清單</h2>
<p class="note"><span class="mono">gaps.csv</span> 僅含表頭，無資料列。本 run 在宣告格線內連續，零拒收。</p>"""

    kicker_market = f" · {esc(market)}" if market else ""
    chart_payload = {
        "schema": "ohlcv_gap_chart/1",
        "title": "close",
        "symbol": symbol,
        "market": market,
        "times": times,
        "closes": closes,
        "absent_markers": absent_markers,
    }

    doc = f"""<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(symbol)}{market_label} · {esc(interval)} 缺 bar 清單</title>
<style>
@page {{ margin: 14mm; }}
html {{ background: #d5d5d0; }}
body {{ margin: 0; color: #161616; font-family: "Songti TC", "PMingLiU", Georgia, serif; }}
.sheet {{ max-width: 920px; margin: 28px auto; background: #fff; padding: 32px 40px 56px; }}
.kicker {{ font-family: ui-monospace, Menlo, monospace; font-size: 12px; letter-spacing: .08em; border-top: 8px solid #161616; padding-top: 10px; margin: 0; }}
h1 {{ font-size: 30px; line-height: 1.15; font-weight: 700; margin: 10px 0 6px; }}
h2 {{ font-size: 18px; margin: 28px 0 8px; border-top: 1px solid #161616; padding-top: 12px; }}
p, li {{ font-size: 16px; line-height: 1.45; }}
table {{ width: 100%; border-collapse: collapse; font-size: 14px; }}
th, td {{ border-bottom: 1px solid #161616; padding: 5px 6px; vertical-align: top; text-align: left; }}
th {{ font-family: ui-monospace, Menlo, monospace; font-size: 11px; font-weight: 650; }}
.note {{ font-family: ui-sans-serif, system-ui, sans-serif; font-size: 13px; line-height: 1.45; }}
.lede {{ font-size: 17px; line-height: 1.5; }}
code, .mono {{ font-family: ui-monospace, Menlo, monospace; font-size: 13px; }}
.chart-wrap {{ position: relative; width: 100%; height: 320px; margin: 12px 0; }}
.chart-wrap canvas {{ display: block; width: 100% !important; height: 100% !important; }}
.fail {{ color: #7a1f1a; font-weight: 700; }}
.rejected {{ border-left: 4px solid #7a1f1a; padding-left: 12px; margin: 12px 0; }}
</style>
</head>
<body>
<main class="sheet">
<p class="kicker">OHLCV 正規化{kicker_market} · 虛構樣本 · 非行情下載</p>
<h1>K 線 CSV 正規化（{esc(symbol)}{market_label} · {esc(interval)}）</h1>
<p class="lede">輸入檔 <span class="mono">{esc(source_file)}</span>；<span class="mono">symbol</span>／<span class="mono">market</span>／<span class="mono">interval</span> 由使用者宣告。</p>
<p class="lede">本 run 依宣告的 {esc(interval)} 格線應有 <strong>{expected_bars}</strong> 根 bar；寫入 <span class="mono">candles.csv</span> <strong>{written}</strong> 行；另有 <strong>{not_written}</strong> 行未寫入（{written} + {not_written} = {expected_bars}）。沒有補值。</p>

<h2>收盤價走勢（僅已寫入列）</h2>
<div class="chart-wrap"><canvas id="chart-close" role="img" aria-label="close 對 UTC 開盤時間"></canvas></div>
<p class="note">虛線標示缺 bar 的 UTC 開盤時間（未補價、未畫入折線點）。</p>
{reject_block}

{gap_section}
</main>
<script>
window.__OHLCV_GAP_CHART__ = {json.dumps(chart_payload, ensure_ascii=False)};
</script>
<script src="{esc(chart_cdn_url)}" crossorigin="anonymous"></script>
<script>
{CHART_RENDER_SCRIPT}
</script>
</body>
</html>
"""
    path.write_text(doc, encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser(description="Normalize OHLCV CSV to UTC candles and gap/reject reports.")
    ap.add_argument("--input", required=True, help="input CSV path")
    ap.add_argument("--interval", default="1h", help="expected bar interval, e.g. 1m,5m,1h,1d")
    ap.add_argument("--output-dir", default="planning/work/ohlcv_csv_normalize/out")
    ap.add_argument("--time-col", default=None)
    ap.add_argument("--symbol", default="SYNTH")
    ap.add_argument("--market", default="", help="market label for reports (does not affect grid logic)")
    ap.add_argument("--delimiter", default=",")
    ap.add_argument(
        "--emit-html",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="write gaps.html",
    )
    ap.add_argument(
        "--emit-summary-json",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="write normalize_summary.json",
    )
    ap.add_argument("--chart-cdn-url", default=CHART_CDN_URL, help="Chart.js script URL for gaps.html")
    args = ap.parse_args()

    input_path = Path(args.input)
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    headers, rows = read_input_csv(input_path, args.delimiter)
    rows_data = len(rows)
    time_col = args.time_col or pick_col(headers, TIME_ALIASES)
    if not time_col:
        raise SystemExit("No time column found")

    colmap: dict[str, str] = {}
    for out_col, aliases in ALIASES.items():
        src = pick_col(headers, aliases)
        if src:
            colmap[out_col] = src
    missing_cols = [c for c in OHLCV if c not in colmap]
    if missing_cols:
        raise SystemExit("Missing OHLCV columns: " + ",".join(missing_cols))

    step = parse_interval(args.interval)
    valid: list[dict[str, object]] = []
    rejects: list[dict[str, str]] = []
    seen_utc: set[str] = set()

    for row in rows:
        ts_raw = row.get(time_col, "")
        ts = parse_timestamp(ts_raw)
        nums = {c: try_float(row.get(colmap[c], "")) for c in OHLCV}

        gap_base = {
            "symbol": args.symbol,
            "interval": args.interval,
            "source_open": row.get(colmap["open"], "").strip(),
            "source_high": row.get(colmap["high"], "").strip(),
            "source_low": row.get(colmap["low"], "").strip(),
            "source_close": row.get(colmap["close"], "").strip(),
        }

        if ts is None:
            continue

        utc_key = format_utc_z(ts)
        reasons: list[str] = []
        for c in OHLCV:
            if nums[c] is None:
                reasons.append("invalid_" + c)
        if (
            nums["high"] is not None
            and nums["low"] is not None
            and nums["high"] < nums["low"]
        ):
            reasons.append("high_below_low")

        if reasons:
            if "high_below_low" in reasons:
                rejects.append(
                    {
                        **gap_base,
                        "missing_open_time_utc": utc_key,
                        "reason": "rejected_high_below_low",
                    }
                )
            continue

        if utc_key in seen_utc:
            continue
        seen_utc.add(utc_key)

        valid.append(
            {
                "open_time_utc": utc_key,
                "_sort": ts,
                "open": nums["open"],
                "high": nums["high"],
                "low": nums["low"],
                "close": nums["close"],
                "volume": nums["volume"],
            }
        )

    valid.sort(key=lambda r: r["_sort"])  # type: ignore[arg-type, return-value]

    candles_out: list[dict[str, str]] = []
    for r in valid:
        candles_out.append(
            {
                "symbol": args.symbol,
                "interval": args.interval,
                "open_time_utc": str(r["open_time_utc"]),
                "open": fmt_price(float(r["open"])),  # type: ignore[arg-type]
                "high": fmt_price(float(r["high"])),  # type: ignore[arg-type]
                "low": fmt_price(float(r["low"])),  # type: ignore[arg-type]
                "close": fmt_price(float(r["close"])),  # type: ignore[arg-type]
                "volume": fmt_volume(float(r["volume"])),  # type: ignore[arg-type]
            }
        )

    candles_path = out_dir / "candles.csv"
    with candles_path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=CANDLES_HEADER)
        writer.writeheader()
        writer.writerows(candles_out)

    gap_rows: list[dict[str, str]] = []
    if candles_out:
        by_utc = {c["open_time_utc"] for c in candles_out}
        reject_times = {r["missing_open_time_utc"] for r in rejects}
        start = parse_timestamp(candles_out[0]["open_time_utc"])
        end = parse_timestamp(candles_out[-1]["open_time_utc"])
        assert start is not None and end is not None

        expected_bars = 0
        for slot in iter_grid(start, end, step):
            expected_bars += 1
            key = format_utc_z(slot)
            if key in by_utc:
                continue
            if key in reject_times:
                for r in rejects:
                    if r["missing_open_time_utc"] == key:
                        gap_rows.append(r)
                continue
            gap_rows.append(
                {
                    "symbol": args.symbol,
                    "interval": args.interval,
                    "missing_open_time_utc": key,
                    "reason": "absent",
                    "source_open": "",
                    "source_high": "",
                    "source_low": "",
                    "source_close": "",
                }
            )

        gap_rows.sort(key=lambda g: g["missing_open_time_utc"])

    gaps_path = out_dir / "gaps.csv"
    with gaps_path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=GAPS_HEADER)
        writer.writeheader()
        writer.writerows(gap_rows)

    expected_bar_count = len(candles_out) + len(gap_rows)
    tz_examples = _source_tz_examples(rows, time_col)
    all_utc_z = _input_timestamps_all_utc_z(rows, time_col)

    if args.emit_html:
        write_gaps_html(
            out_dir / "gaps.html",
            symbol=args.symbol,
            market=args.market,
            interval=args.interval,
            source_file=input_path.name,
            candles=candles_out,
            gap_rows=gap_rows,
            expected_bars=expected_bar_count,
            chart_cdn_url=args.chart_cdn_url,
        )

    if args.emit_summary_json:
        write_normalize_summary(
            out_dir / "normalize_summary.json",
            source_file=input_path.name,
            symbol=args.symbol,
            market=args.market,
            interval=args.interval,
            rows_data=rows_data,
            time_col=time_col,
            colmap=colmap,
            tz_examples=tz_examples,
            candles_rows=len(candles_out),
            gap_rows=gap_rows,
            expected_bars=expected_bar_count,
            all_utc_z=all_utc_z,
        )

    print("wrote " + str(candles_path))
    print("wrote " + str(gaps_path))
    if args.emit_html:
        print("wrote " + str(out_dir / "gaps.html"))
    if args.emit_summary_json:
        print("wrote " + str(out_dir / "normalize_summary.json"))


if __name__ == "__main__":
    main()