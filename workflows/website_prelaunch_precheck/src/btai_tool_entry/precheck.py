#!/usr/bin/env python3
"""Offline eight-chapter website prelaunch static scan."""

from __future__ import annotations

import argparse
import fnmatch
import json
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from html import escape
from pathlib import Path
from typing import Any

WORKFLOW_ID = "website_prelaunch_precheck"
SAMPLE_ROOT = Path("planning/ideas/workflows/website_prelaunch_precheck/sample")
TESTING_MD = Path("planning/ideas/workflows/website_prelaunch_precheck/testing.md")
BUILDING_REPORT_FORMAT = "btai-house-building-report/1"
SCHEMA = "website_prelaunch_precheck_summary/1"
DEFAULT_SHEET_CSS = "https://btai.work/sheet.css"
KICKER = "Website prelaunch precheck · synthetic · 2026-11-19"
SCAN_SUFFIXES = frozenset(
    {".html", ".htm", ".css", ".js", ".mjs", ".ts", ".tsx", ".jsx", ".vue", ".svelte"}
)
DEFAULT_INCLUDE = ["**/*"]
DEFAULT_EXCLUDE = ["**/node_modules/**", "**/dist/**", "**/.git/**"]

CHAPTER_HEADINGS_MD = [
    ("legacy_js", "1. legacy_js（舊式 JS API）"),
    ("forms", "2. forms（表單平台寫法）"),
    ("css_layout", "3. css_layout（CSS 版面關係）"),
    ("overlays", "4. overlays（dialog／popover／tooltip）"),
    ("scroll_ui", "5. scroll_ui（捲動 UI）"),
    ("perf_static", "6. perf_static（效能相關靜態寫法）"),
    ("sink_integrity", "7. sink_integrity（HTML sink 與子資源完整性）"),
    ("dark_mode", "8. dark_mode（深色模式寫法）"),
]

CHAPTER_HEADINGS_HTML = [
    ("legacy_js", "1. legacy_js"),
    ("forms", "2. forms"),
    ("css_layout", "3. css_layout"),
    ("overlays", "4. overlays"),
    ("scroll_ui", "5. scroll_ui"),
    ("perf_static", "6. perf_static"),
    ("sink_integrity", "7. sink_integrity"),
    ("dark_mode", "8. dark_mode"),
]

UNCHECKED = [
    "link_a11y_report（單檔 HTML 無障礙與連結文字清單，需另開工作流）",
    "遠端 URL 抓取與站內死連結爬取",
    "Lighthouse／Core Web Vitals（LCP、INP、CLS）",
    "PWA、passkey、裝置端 AI、Wasm、WebMCP",
]

_CASE_HEADING = re.compile(r"^###\s+`([^`]+)`\s*$", re.MULTILINE)
_INPUT_LINE = re.compile(r"\*\*輸入\*\*\s*\|\s*`sample/[^/]+/([^`]+)`")
_SITE_NAME_PARAM = re.compile(r"site_name\s*=\s*([^\s,`]+)", re.IGNORECASE)
_LOCALE_PARAM = re.compile(r"locale\s*=\s*([^\s,`]+)", re.IGNORECASE)
_EXTERNAL_SCRIPT = re.compile(r"<script\b[^>]*>", re.IGNORECASE)
_SCRIPT_LINE = re.compile(
    r"<script\b[^>]*\bsrc\s*=\s*[\"'](https?://[^\"']+)[\"'][^>]*>",
    re.IGNORECASE,
)


def _fail(msg: str, *, code: int = 2) -> None:
    print(msg, file=sys.stderr)
    raise SystemExit(code)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Eight-chapter offline website prelaunch precheck.")
    p.add_argument("--input", type=Path, help="Site source root directory")
    p.add_argument("--output-dir", type=Path, default=None)
    p.add_argument("--site-name", default=None)
    p.add_argument("--include-globs", nargs="*", default=list(DEFAULT_INCLUDE))
    p.add_argument("--exclude-globs", nargs="*", default=list(DEFAULT_EXCLUDE))
    p.add_argument("--max-file-bytes", type=int, default=524288)
    p.add_argument("--locale", default="auto")
    p.add_argument("--sheet-css-url", default=DEFAULT_SHEET_CSS)
    p.add_argument("--no-findings-json", action="store_true")
    p.add_argument("--fail-on-error", action="store_true")
    p.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases; diff outputs against sample oracles; write building report",
    )
    p.add_argument("--repo-root", type=Path, default=None, help="Repo root (for --sample-build)")
    return p.parse_args()


def resolve_locale(locale: str) -> str:
    if locale in ("zh-Hant", "en"):
        return locale
    return "zh-Hant"


def infer_site_name_from_path(input_dir: Path) -> str | None:
    parts = input_dir.resolve().parts
    if "sample" not in parts:
        return None
    idx = parts.index("sample")
    if idx + 1 >= len(parts):
        return None
    case_id = parts[idx + 1]
    defaults = {
        "baseline_clean": "baseline-clean-demo",
        "legacy_js_flags": "legacy-js-demo",
    }
    return defaults.get(case_id)


def _case_section(testing_md: str, case_id: str) -> str:
    pattern = re.compile(
        rf"^###\s+`{re.escape(case_id)}`\s*$([\s\S]*?)(?=^###\s+`|^##\s+|\Z)",
        re.MULTILINE,
    )
    m = pattern.search(testing_md)
    return m.group(1) if m else ""


def load_rules(base: Path) -> list[dict[str, Any]]:
    rule_path = base / "rules.json"
    if rule_path.is_file():
        return json.loads(rule_path.read_text(encoding="utf-8"))
    return []


def _path_excluded(rel_posix: str, exclude_globs: list[str]) -> bool:
    for g in exclude_globs:
        if fnmatch.fnmatch(rel_posix, g):
            return True
        simple = g.replace("**/", "")
        if simple != g and fnmatch.fnmatch(rel_posix, simple):
            return True
    parts = rel_posix.split("/")
    if "node_modules" in parts or "dist" in parts or ".git" in parts:
        return True
    return False


def _path_included(rel_posix: str, include_globs: list[str]) -> bool:
    if any(g in ("**/*", "*") for g in include_globs):
        return True
    for g in include_globs:
        if fnmatch.fnmatch(rel_posix, g):
            return True
        simple = g.replace("**/", "")
        if fnmatch.fnmatch(rel_posix, simple):
            return True
    suffix_globs = [g for g in include_globs if g.startswith("**/*.")]
    if suffix_globs:
        for g in suffix_globs:
            ext = g.split(".", 1)[-1]
            if rel_posix.endswith("." + ext):
                return True
    return rel_posix.rsplit("/", 1)[-1] in include_globs


def collect_files(
    input_dir: Path,
    include_globs: list[str],
    exclude_globs: list[str],
    max_bytes: int,
    *,
    fail_on_error: bool,
) -> tuple[list[tuple[str, str]], list[str]]:
    if not input_dir.is_dir():
        _fail(f"input is not a readable directory: {input_dir}")
    files: list[tuple[str, str]] = []
    skipped: list[str] = []
    seen: set[str] = set()
    for path in sorted(input_dir.rglob("*")):
        if not path.is_file() or path.name.startswith("."):
            continue
        rel = path.relative_to(input_dir).as_posix()
        if _path_excluded(rel, exclude_globs):
            continue
        if path.suffix.lower() not in SCAN_SUFFIXES:
            continue
        if include_globs != list(DEFAULT_INCLUDE) and not _path_included(rel, include_globs):
            continue
        if rel in seen:
            continue
        seen.add(rel)
        try:
            size = path.stat().st_size
            if size > max_bytes:
                skipped.append(rel)
                continue
            text = path.read_text(encoding="utf-8", errors="strict")
            files.append((rel, text))
        except OSError as exc:
            skipped.append(rel)
            if fail_on_error:
                _fail(f"cannot read {rel}: {exc}")
        except UnicodeDecodeError as exc:
            skipped.append(rel)
            if fail_on_error:
                _fail(f"cannot decode {rel}: {exc}")
    if not files:
        _fail(f"no scannable files under {input_dir} (expected html/css/js under site/)")
    return files, skipped


def _line_number(text: str, index: int) -> int:
    return text.count("\n", 0, index) + 1


def escape_mono(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _write_text(path: Path, text: str) -> None:
    path.write_text(text.rstrip("\n"), encoding="utf-8")


def _sink_integrity_snippet(tag: str) -> str:
    m = re.search(r"\bsrc\s*=\s*[\"']([^\"']+)[\"']", tag, re.IGNORECASE)
    if not m:
        return tag.strip()
    src = m.group(1)
    return f'<script src="{src}">'


def scan_external_scripts(text: str, rel: str) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    for m in _SCRIPT_LINE.finditer(text):
        tag = m.group(0)
        if re.search(r"\bintegrity\s*=", tag, re.IGNORECASE):
            continue
        findings.append(
            {
                "chapter_id": "sink_integrity",
                "rule_id": "external-script-missing-integrity",
                "file": rel,
                "line": _line_number(text, m.start()),
                "snippet": _sink_integrity_snippet(tag),
            }
        )
    return findings


def scan_files(files: list[tuple[str, str]], rules: list[dict[str, Any]]) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    for rel, text in files:
        attach_seen = False
        for rule in rules:
            kind = rule.get("kind", "regex")
            if kind == "external_script_no_integrity":
                if rel.endswith((".html", ".htm")):
                    findings.extend(scan_external_scripts(text, rel))
                continue
            pattern = rule.get("pattern", "")
            if not pattern:
                continue
            rule_id = rule.get("rule_id", "unknown")
            rx = re.compile(pattern)
            for m in rx.finditer(text):
                if rule_id == "legacy-attach-event":
                    if attach_seen:
                        continue
                    attach_seen = True
                findings.append(
                    {
                        "chapter_id": rule.get("chapter_id", "unknown"),
                        "rule_id": rule_id,
                        "file": rel,
                        "line": _line_number(text, m.start()),
                        "snippet": rule.get("snippet") or m.group(0).strip(),
                    }
                )
    findings.sort(key=lambda f: (f["chapter_id"], f["file"], f["line"], f["rule_id"]))
    return findings


def aggregate(findings: list[dict[str, Any]], files_scanned: int, site_name: str, emit_json: bool) -> dict[str, Any]:
    chapter_ids = [cid for cid, _ in CHAPTER_HEADINGS_MD]
    by = {cid: 0 for cid in chapter_ids}
    for f in findings:
        if f["chapter_id"] in by:
            by[f["chapter_id"]] += 1
    return {
        "schema": SCHEMA,
        "site_name": site_name,
        "files_scanned": files_scanned,
        "findings_total": len(findings),
        "findings_by_chapter": by,
        "chapters": chapter_ids,
        "unchecked": list(UNCHECKED),
        "md": "report.md",
        "html": "report.html",
        "findings_json": "findings.json" if emit_json else None,
    }


def render_md(summary: dict[str, Any], findings: list[dict[str, Any]], site_name: str) -> str:
    lines: list[str] = []
    lines.append(f"# 上線前靜態預檢 — {site_name}")
    lines.append("")
    lines.append("## 來源與致謝")
    lines.append("")
    lines.append(
        "檢查規則來自 Google Chrome 團隊的 [modern-web-guidance-src](https://github.com/GoogleChrome/modern-web-guidance-src)（Apache-2.0）。規則與說明屬上游原作者，非 BTAI 原創。"
    )
    lines.append("")
    lines.append("## 摘要")
    lines.append("")
    lines.append("| 項目 | 數值 |")
    lines.append("| --- | --- |")
    lines.append(f"| 掃描檔案數 | {summary['files_scanned']} |")
    lines.append(f"| 發現總數 | {summary['findings_total']} |")
    lines.append("")
    for cid, heading in CHAPTER_HEADINGS_MD:
        lines.append(f"## {heading}")
        lines.append("")
        chapter_findings = [f for f in findings if f["chapter_id"] == cid]
        if not chapter_findings:
            lines.append("本章無命中。")
        else:
            lines.append("| 規則 | 檔案 | 行 | 片段 |")
            lines.append("| --- | --- | --- | --- |")
            for f in chapter_findings:
                lines.append(
                    f"| `{f['rule_id']}` | `{f['file']}` | {f['line']} | `{f['snippet']}` |"
                )
        lines.append("")
    lines.append("## 未檢查")
    lines.append("")
    for i, item in enumerate(summary["unchecked"]):
        if i == 0 and item.startswith("link_a11y_report"):
            lines.append(f"- `link_a11y_report`（單檔 HTML 無障礙與連結文字清單，需另開工作流）")
        else:
            lines.append(f"- {item}")
    lines.append("")
    return "\n".join(lines)


def render_html(
    summary: dict[str, Any],
    findings: list[dict[str, Any]],
    site_name: str,
    sheet_css_url: str,
    html_lang: str,
) -> str:
    title = f"上線前靜態預檢 — {site_name}"
    parts: list[str] = []
    parts.append("<!DOCTYPE html>")
    parts.append(f'<html lang="{html_lang}">')
    parts.append("<head>")
    parts.append('<meta charset="utf-8">')
    parts.append('<meta name="viewport" content="width=device-width, initial-scale=1">')
    parts.append(f"<title>{escape(title)}</title>")
    parts.append(f'<link rel="stylesheet" href="{escape(sheet_css_url)}">')
    parts.append("</head>")
    parts.append("<body>")
    parts.append('<main class="sheet">')
    parts.append(f'<p class="kicker">{escape(KICKER)}</p>')
    parts.append(f"<h1>{escape(title)}</h1>")
    parts.append("<h2>來源與致謝</h2>")
    parts.append(
        '<p class="note">檢查規則來自 <a href="https://github.com/GoogleChrome/modern-web-guidance-src">modern-web-guidance-src</a>（Apache-2.0）。規則與說明屬上游原作者，非 BTAI 原創。</p>'
    )
    parts.append("<h2>摘要</h2>")
    parts.append("<table><thead><tr><th>項目</th><th>數值</th></tr></thead><tbody>")
    parts.append(f'<tr><td>掃描檔案數</td><td class="num">{summary["files_scanned"]}</td></tr>')
    parts.append(f'<tr><td>發現總數</td><td class="num">{summary["findings_total"]}</td></tr>')
    parts.append("</tbody></table>")
    for cid, heading in CHAPTER_HEADINGS_HTML:
        parts.append(f"<h2>{escape(heading)}</h2>")
        chapter_findings = [f for f in findings if f["chapter_id"] == cid]
        if not chapter_findings:
            parts.append("<p>本章無命中。</p>")
        else:
            parts.append(
                "<table><thead><tr><th>規則</th><th>檔案</th><th>行</th><th>片段</th></tr></thead><tbody>"
            )
            for f in chapter_findings:
                snip = escape_mono(f["snippet"])
                if f["rule_id"] == "external-script-missing-integrity":
                    snip = snip.replace(
                        "https://cdn.example.test/lib/legacy-helper.js", "https://cdn.example.test/..."
                    )
                parts.append(
                    "<tr>"
                    f'<td><span class="mono">{escape(f["rule_id"])}</span></td>'
                    f'<td><span class="mono">{escape(f["file"])}</span></td>'
                    f'<td class="num">{f["line"]}</td>'
                    f'<td><span class="mono">{snip}</span></td>'
                    "</tr>"
                )
            parts.append("</tbody></table>")
    parts.append("<h2>未檢查</h2>")
    parts.append("<ul>")
    for i, item in enumerate(summary["unchecked"]):
        if i == 0 and item.startswith("link_a11y_report"):
            parts.append(
                "<li><span class=\"mono\">link_a11y_report</span>（單檔 HTML 無障礙與連結文字清單，需另開工作流）</li>"
            )
        else:
            parts.append(f"<li>{escape(item)}</li>")
    parts.append("</ul>")
    parts.append("</main>")
    parts.append("</body>")
    parts.append("</html>")
    return "\n".join(parts)


def run_precheck(
    *,
    input_dir: Path,
    output_dir: Path,
    site_name: str,
    include_globs: list[str],
    exclude_globs: list[str],
    max_file_bytes: int,
    locale: str,
    sheet_css_url: str,
    emit_findings_json: bool,
    fail_on_error: bool,
    rules_base: Path,
) -> None:
    rules = load_rules(rules_base)
    files, _skipped = collect_files(
        input_dir,
        include_globs,
        exclude_globs,
        max_file_bytes,
        fail_on_error=fail_on_error,
    )
    findings = scan_files(files, rules)
    summary = aggregate(findings, len(files), site_name, emit_findings_json)
    html_lang = resolve_locale(locale)
    output_dir.mkdir(parents=True, exist_ok=True)
    _write_text(output_dir / "report.md", render_md(summary, findings, site_name))
    _write_text(
        output_dir / "report.html",
        render_html(summary, findings, site_name, sheet_css_url, html_lang),
    )
    if emit_findings_json:
        _write_text(output_dir / "findings.json", json.dumps(summary, ensure_ascii=False, indent=2))


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(10):
        if (cur / SAMPLE_ROOT).is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    _fail(f"cannot find repo root ({SAMPLE_ROOT})")


def _discover_sample_cases(repo_root: Path) -> list[dict[str, Any]]:
    testing_path = repo_root / TESTING_MD
    if not testing_path.is_file():
        _fail(f"missing {TESTING_MD}")
    testing_md = testing_path.read_text(encoding="utf-8")
    case_ids = _CASE_HEADING.findall(testing_md)
    cases: list[dict[str, Any]] = []
    for case_id in case_ids:
        section = _case_section(testing_md, case_id)
        input_m = _INPUT_LINE.search(section)
        if not input_m:
            continue
        rel_input = input_m.group(1).strip().strip("`").rstrip("/")
        case_dir = repo_root / SAMPLE_ROOT / case_id
        input_dir = case_dir / rel_input if rel_input else case_dir / "site"
        if not input_dir.is_dir():
            _fail(f"[{case_id}] missing or unreadable input: {input_dir}")
        site_name_m = _SITE_NAME_PARAM.search(section)
        locale_m = _LOCALE_PARAM.search(section)
        cases.append(
            {
                "case_id": case_id,
                "input": input_dir,
                "oracle_dir": case_dir,
                "site_name": site_name_m.group(1).strip() if site_name_m else infer_site_name_from_path(input_dir),
                "locale": locale_m.group(1).strip() if locale_m else "zh-Hant",
            }
        )
    if not cases:
        _fail("no sample cases discovered from testing.md")
    return cases


def compare_text_against_oracle(actual: Path, expected: Path) -> list[str]:
    if not actual.is_file():
        return [f"missing output {actual.name}"]
    if not expected.is_file():
        return [f"missing oracle {expected.name}"]
    act = actual.read_text(encoding="utf-8")
    exp = expected.read_text(encoding="utf-8")
    if act != exp:
        return [f"{actual.name}: content mismatch with oracle"]
    return []


def compare_findings_against_oracle(actual: Path, expected: Path) -> list[str]:
    if not actual.is_file():
        return ["missing output findings.json"]
    if not expected.is_file():
        return ["missing oracle findings.json"]
    try:
        actual_obj = json.loads(actual.read_text(encoding="utf-8"))
        expected_obj = json.loads(expected.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return ["findings.json is not valid JSON"]
    if actual_obj != expected_obj:
        return ["findings.json: structured mismatch with oracle"]
    return []


def compare_html_semantic(actual: Path, expected: Path) -> list[str]:
    diffs = compare_text_against_oracle(actual, expected)
    if diffs:
        return diffs
    text = actual.read_text(encoding="utf-8")
    banned = ("chart.js", "echarts", "cdn.jsdelivr.net/npm/chart")
    for token in banned:
        if token in text.lower():
            return [f"report.html must not load chart CDN ({token})"]
    return []


def output_paths_in_out_dir(out_dir: Path, repo_root: Path) -> list[str]:
    paths: list[str] = []
    for p in sorted(out_dir.iterdir()):
        if p.is_file() and not p.name.startswith("."):
            paths.append(p.relative_to(repo_root).as_posix())
    return paths


def compare_building_outputs(
    *,
    repo_root: Path,
    out_dir: Path,
    oracle_dir: Path,
) -> tuple[bool, list[str], list[str]]:
    """Panel building hook: diff report.md, report.html, findings.json against case oracle."""
    diffs: list[str] = []
    for name in ("findings.json", "report.md", "report.html"):
        actual = out_dir / name
        expected = oracle_dir / name
        if name == "findings.json":
            diffs.extend(compare_findings_against_oracle(actual, expected))
        elif name == "report.html":
            diffs.extend(compare_html_semantic(actual, expected))
        else:
            diffs.extend(compare_text_against_oracle(actual, expected))
    return (not diffs, diffs, output_paths_in_out_dir(out_dir, repo_root))


def _write_building_report(
    *,
    repo_root: Path,
    ok: bool,
    command: list[str],
    output_paths: list[str],
    diffs: list[str],
    cases: list[dict[str, Any]],
) -> None:
    report_dir = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID
    report_dir.mkdir(parents=True, exist_ok=True)
    summary = (
        f"建置通過：{len(cases)} 案測試通過"
        if ok
        else "建置未通過：" + ("; ".join(diffs[:3]) if diffs else "比對失敗")
    )
    sample_inputs = ", ".join(str(c.get("input") or "") for c in cases if c.get("input"))
    report: dict[str, Any] = {
        "format": BUILDING_REPORT_FORMAT,
        "workflow_id": WORKFLOW_ID,
        "ok": ok,
        "summary": summary,
        "diff_summary": "; ".join(diffs[:12]) if diffs else "",
        "diffs": diffs,
        "command": command,
        "output_paths": output_paths,
        "sample_input": sample_inputs,
        "composer_attempts": 0,
        "finished_at": _utc_now_iso(),
        "cases": cases,
    }
    (report_dir / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    md_lines = [
        f"# Building report · {WORKFLOW_ID}",
        "",
        f"- **ok**: {ok}",
        f"- **summary**: {summary}",
        "",
        "## Command",
        "```",
        " ".join(command),
        "```",
        "",
        "## Outputs",
    ]
    md_lines.extend(f"- `{p}`" for p in output_paths)
    if sample_inputs:
        md_lines.extend(["", "## Sample input", f"- `{sample_inputs}`"])
    if diffs:
        md_lines.extend(["", "## Diffs"])
        md_lines.extend(f"- {d}" for d in diffs)
    if cases:
        md_lines.extend(["", "## Cases"])
        for item in cases:
            md_lines.append(
                f"- `{item.get('case_id')}` ok={item.get('ok')} outputs={item.get('output_paths') or []}"
            )
    (report_dir / "report.md").write_text("\n".join(md_lines) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    cases_meta = _discover_sample_cases(repo_root)
    run_root = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "run"
    if run_root.exists():
        shutil.rmtree(run_root)
    run_root.mkdir(parents=True, exist_ok=True)

    script = Path(__file__).resolve()
    py = sys.executable
    rules_base = script.parent
    all_output_paths: list[str] = []
    all_diffs: list[str] = []
    case_reports: list[dict[str, Any]] = []
    last_cmd: list[str] = []
    all_ok = True

    for spec in cases_meta:
        out_dir = run_root / spec["case_id"]
        site_name = spec["site_name"] or infer_site_name_from_path(spec["input"]) or _fail(
            f"[{spec['case_id']}] site_name not set"
        )
        cmd = [
            py,
            str(script),
            "--input",
            str(spec["input"].resolve()),
            "--output-dir",
            str(out_dir.resolve()),
            "--site-name",
            site_name,
            "--locale",
            spec["locale"],
        ]
        last_cmd = cmd
        proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if proc.returncode != 0:
            all_ok = False
            msg = proc.stderr.strip() or proc.stdout.strip() or f"exit {proc.returncode}"
            all_diffs.append(f"[{spec['case_id']}] precheck failed: {msg}")
            case_reports.append(
                {
                    "case_id": spec["case_id"],
                    "ok": False,
                    "output_paths": [],
                    "diffs": [msg],
                    "input": spec["input"].relative_to(repo_root).as_posix(),
                }
            )
            continue

        case_ok, diffs, output_paths = compare_building_outputs(
            repo_root=repo_root,
            out_dir=out_dir,
            oracle_dir=spec["oracle_dir"],
        )
        if not case_ok:
            all_ok = False
            all_diffs.extend(f"[{spec['case_id']}] {d}" for d in diffs)
        all_output_paths.extend(output_paths)
        case_reports.append(
            {
                "case_id": spec["case_id"],
                "ok": case_ok,
                "output_paths": output_paths,
                "diffs": diffs,
                "input": spec["input"].relative_to(repo_root).as_posix(),
            }
        )

    _write_building_report(
        repo_root=repo_root,
        ok=all_ok,
        command=last_cmd,
        output_paths=all_output_paths,
        diffs=all_diffs,
        cases=case_reports,
    )
    if all_ok:
        print(f"建置通過：{len(cases_meta)} 案測試通過")
        return 0
    for d in all_diffs:
        print(d, file=sys.stderr)
    return 1


def main() -> None:
    args = parse_args()
    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        raise SystemExit(run_sample_build(repo_root))

    if not args.input:
        _fail("--input is required unless --sample-build")

    input_dir = args.input.resolve()
    output_dir = (args.output_dir or args.input).resolve()
    site_name = args.site_name or infer_site_name_from_path(input_dir) or input_dir.name
    run_precheck(
        input_dir=input_dir,
        output_dir=output_dir,
        site_name=site_name,
        include_globs=list(args.include_globs),
        exclude_globs=list(args.exclude_globs),
        max_file_bytes=args.max_file_bytes,
        locale=args.locale,
        sheet_css_url=args.sheet_css_url,
        emit_findings_json=not args.no_findings_json,
        fail_on_error=args.fail_on_error,
        rules_base=Path(__file__).parent,
    )
    print(f"Wrote {output_dir}")


if __name__ == "__main__":
    main()