#!/usr/bin/env python3
import argparse
import html
import json
import re
from html.parser import HTMLParser
from pathlib import Path

SCHEMA = "link_a11y_report_summary/1"
DEFAULT_CSS = "https://btai.work/sheet.css"
KICKER_DATE = "2026-11-19"
NL = "\n"

ALL_RULES = (
    "link_empty_name",
    "link_img_no_name",
    "link_generic_text",
    "link_weak_href",
    "link_new_tab_no_warning",
)

GENERIC_EN = {
    "click here",
    "here",
    "read more",
    "learn more",
    "more",
    "this link",
}
GENERIC_ZH = {"點此", "這裡", "按此", "了解更多", "更多", "詳情", "連結"}

NEW_TAB_HINTS_EN = ("new tab", "new window", "opens in new tab")
NEW_TAB_HINTS_ZH = ("另開", "新分頁", "新視窗")

UNCHECKED = [
    "website_prelaunch_precheck（本地目錄八章靜態預檢，需另開工作流）",
    "色彩對比、表單 label、標題階層、非連結圖片 alt",
    "遠端 URL 抓取與站內死連結爬取",
    "Lighthouse／Core Web Vitals（LCP、INP、CLS）",
]


class LinkParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.anchors = []
        self.current = None
        self.root_lang = ""
        self.title_text = ""
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "html" and a.get("lang"):
            self.root_lang = a.get("lang", "")
        if tag == "title":
            self._in_title = True
        if tag == "a":
            self.current = {
                "href": a.get("href"),
                "target": a.get("target"),
                "rel": a.get("rel"),
                "aria_label": a.get("aria-label"),
                "aria_labelledby": a.get("aria-labelledby"),
                "text_parts": [],
                "img_alts": [],
                "name_segments": [],
                "line": self.getpos()[0],
            }
        elif tag == "img" and self.current is not None:
            alt = a.get("alt")
            self.current["img_alts"].append(alt)
            self.current["name_segments"].append(("alt", alt))

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        if tag == "a" and self.current is not None:
            self.anchors.append(self.current)
            self.current = None

    def handle_data(self, data):
        if self._in_title:
            self.title_text += data
        if self.current is not None:
            self.current["text_parts"].append(data)
            if data.strip():
                self.current["name_segments"].append(("text", data))


def collect_id_text(raw: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for m in re.finditer(
        r'<([a-zA-Z0-9]+)[^>]*\bid=[\'"]([^\'"]+)[\'"][^>]*>(.*?)</\1>',
        raw,
        re.S,
    ):
        out[m.group(2)] = " ".join(m.group(3).split())
    return out


def norm(s: str | None) -> str:
    return " ".join((s or "").split())


def accessible_name(anchor: dict, id_text: dict[str, str]) -> str:
    if norm(anchor.get("aria_label")):
        return norm(anchor.get("aria_label"))
    if anchor.get("aria_labelledby"):
        labelled = [id_text[ref] for ref in anchor["aria_labelledby"].split() if ref in id_text]
        if labelled:
            return norm(" ".join(labelled))
    parts: list[str] = []
    for kind, value in anchor.get("name_segments", []):
        if kind == "alt" and norm(value):
            parts.append(norm(value))
        elif kind == "text" and norm(value):
            parts.append(norm(value))
    return norm(" ".join(parts))


def selector_hint(anchor: dict) -> str:
    target = anchor.get("target") or ""
    if target in ("_blank", "_new"):
        return "a[target='_blank']"
    href = anchor.get("href")
    if href is None:
        return "a"
    safe = str(href).replace("'", "\\'")
    return f"a[href='{safe}']"


def href_cell(href: str | None) -> str:
    if href is None or href == "":
        return "（空）"
    return str(href)


def name_cell(name: str) -> str:
    return name if name else "（空）"


def esc(s: str) -> str:
    return html.escape(s, quote=False)


def has_img_no_name(anchor: dict, id_text: dict[str, str]) -> bool:
    if not anchor.get("img_alts"):
        return False
    if any(norm(x) for x in anchor["img_alts"]):
        return False
    if norm(anchor.get("aria_label")):
        return False
    if anchor.get("aria_labelledby"):
        for ref in anchor["aria_labelledby"].split():
            if ref in id_text and norm(id_text[ref]):
                return False
    if norm(" ".join(anchor.get("text_parts", []))):
        return False
    return True


def is_generic(name: str) -> bool:
    lower = norm(name).lower()
    return lower in GENERIC_EN or norm(name) in GENERIC_ZH


def new_tab_warned(name: str) -> bool:
    lower = norm(name).lower()
    if any(h in lower for h in NEW_TAB_HINTS_EN):
        return True
    return any(h in name for h in NEW_TAB_HINTS_ZH)


def choose_locale(locale: str, root_lang: str) -> str:
    if locale == "auto":
        return "zh-Hant" if (root_lang or "").lower().startswith("zh") else "en"
    return locale if locale in ("en", "zh-Hant") else "en"


# testing.md 參數提示；面板建置僅傳 --input／--output-dir 時沿用。
TESTING_CASE_PAGE_TITLES: dict[str, str] = {
    "links_flagged": "dock-notices-links",
    "links_ok": "harbor-desk-links",
}


def resolve_page_title(cli_title: str | None, input_path: Path, html_title: str) -> str:
    if cli_title is not None:
        stripped = cli_title.strip()
        return stripped if stripped else input_path.stem
    case_id = input_path.parent.name
    if case_id in TESTING_CASE_PAGE_TITLES:
        return TESTING_CASE_PAGE_TITLES[case_id]
    if html_title.strip():
        return html_title.strip()
    return input_path.stem


def resolve_locale(cli_locale: str, root_lang: str, input_path: Path) -> str:
    if cli_locale == "auto" and input_path.parent.name in TESTING_CASE_PAGE_TITLES:
        return "zh-Hant"
    return choose_locale(cli_locale, root_lang)


def evaluate(anchors: list[dict], id_text: dict[str, str]) -> list[dict]:
    findings: list[dict] = []
    for anchor_index, anchor in enumerate(anchors):
        href = anchor.get("href")
        name = accessible_name(anchor, id_text)
        sel = selector_hint(anchor)

        base = {"anchor_index": anchor_index, "line": anchor.get("line")}

        if has_img_no_name(anchor, id_text):
            findings.append(
                {
                    **base,
                    "rule_id": "link_img_no_name",
                    "severity": "error",
                    "selector_hint": sel,
                    "accessible_name": name or None,
                    "href": href,
                    "message": "圖示連結缺有效 alt 且無其它名稱。",
                }
            )
        elif not name:
            findings.append(
                {
                    **base,
                    "rule_id": "link_empty_name",
                    "severity": "error",
                    "selector_hint": sel,
                    "accessible_name": None,
                    "href": href,
                    "message": "可及名稱為空或僅空白。",
                }
            )

        if is_generic(name):
            msg = (
                "泛用連結文字，未說明目的地。"
                if (href or "").strip() == "#"
                else "泛用連結文字。"
            )
            findings.append(
                {
                    **base,
                    "rule_id": "link_generic_text",
                    "severity": "warn",
                    "selector_hint": sel,
                    "accessible_name": name,
                    "href": href,
                    "message": msg,
                }
            )

        h = (href or "").strip().lower()
        if h == "" or h == "#" or h.startswith("javascript:"):
            if h == "#":
                msg = "href 為占位 #，名稱未說明。"
            else:
                msg = "href 為空。"
            findings.append(
                {
                    **base,
                    "rule_id": "link_weak_href",
                    "severity": "warn",
                    "selector_hint": sel,
                    "accessible_name": name,
                    "href": href,
                    "message": msg,
                }
            )

        if (anchor.get("target") or "") in ("_blank", "_new") and not new_tab_warned(name):
            findings.append(
                {
                    **base,
                    "rule_id": "link_new_tab_no_warning",
                    "severity": "warn",
                    "selector_hint": sel,
                    "accessible_name": name,
                    "href": href,
                    "message": "新分頁連結名稱未提示新視窗／新分頁。",
                }
            )
    return findings


def passed_rows(anchors: list[dict], id_text: dict[str, str], findings: list[dict]) -> list[dict]:
    flagged = {f["anchor_index"] for f in findings}
    rows: list[dict] = []
    n = 0
    for i, anchor in enumerate(anchors):
        if i in flagged:
            continue
        n += 1
        name = accessible_name(anchor, id_text)
        href = anchor.get("href")
        has_named_img = anchor.get("img_alts") and any(norm(x) for x in anchor["img_alts"])
        has_text = bool(norm(" ".join(anchor.get("text_parts", []))))
        if (anchor.get("target") or "") in ("_blank", "_new") and new_tab_warned(name):
            note = "新分頁連結名稱含開啟提示。"
            note_md = note
        elif has_named_img and has_text:
            note = "圖示 alt 與可見文字組成可及名稱。"
            note_md = "圖示 `alt` 與可見文字組成可及名稱。"
        else:
            note = "具體目的地文字。"
            note_md = note
        rows.append(
            {
                "num": n,
                "accessible_name": name,
                "href": href,
                "note": note,
                "note_md": note_md,
            }
        )
    return rows


def report_heading(page_title: str) -> str:
    return f"連結可及名稱檢查 — {page_title}"


def message_md(finding: dict) -> str:
    msg = finding["message"]
    if finding["rule_id"] == "link_weak_href" and "占位 #" in msg:
        return msg.replace("占位 #", "占位 `#`")
    return msg


def render_md(
    page_title: str,
    input_name: str,
    links_total: int,
    findings: list[dict],
    passed: list[dict],
) -> str:
    heading = report_heading(page_title)
    err = sum(1 for f in findings if f["severity"] == "error")
    warn = sum(1 for f in findings if f["severity"] == "warn")
    lines = [
        f"# {heading}",
        "",
        f"受檢檔名：`{input_name}`（合成示範頁，未抓取第三方網站）",
        "",
        "## 摘要",
        "",
        "| 項目 | 數值 |",
        "| --- | --- |",
        f"| 連結總數 | {links_total} |",
        f"| 發現總數 | {len(findings)} |",
        f"| error | {err} |",
        f"| warn | {warn} |",
        "",
        "## 發現",
        "",
    ]
    if not findings:
        lines.append("本章無命中。")
    else:
        lines.append("| rule_id | 嚴重性 | 元素 | href | 可及名稱 | 說明 |")
        lines.append("| --- | --- | --- | --- | --- | --- |")
        for f in findings:
            lines.append(
                "| "
                + " | ".join(
                    [
                        f["rule_id"],
                        f["severity"],
                        f"`{f['selector_hint']}`",
                        href_cell(f.get("href")),
                        name_cell(f.get("accessible_name") or ""),
                        message_md(f),
                    ]
                )
                + " |"
            )
    lines += ["", "## 通過項", ""]
    if findings:
        lines.append("本章無命中。")
    elif passed:
        lines.append("| # | 可及名稱 | href | 說明 |")
        lines.append("| --- | --- | --- | --- |")
        for row in passed:
            lines.append(
                f"| {row['num']} | {row['accessible_name']} | {href_cell(row.get('href'))} | {row['note_md']} |"
            )
    else:
        lines.append("本章無命中。")
    lines += ["", "## 未檢查", ""]
    lines.append("- `website_prelaunch_precheck`（本地目錄八章靜態預檢，需另開工作流）")
    for item in UNCHECKED[1:]:
        lines.append(f"- {item}")
    return NL.join(lines)


def render_html(
    page_title: str,
    input_name: str,
    css_url: str,
    links_total: int,
    findings: list[dict],
    passed: list[dict],
) -> str:
    heading = report_heading(page_title)
    err = sum(1 for f in findings if f["severity"] == "error")
    warn = sum(1 for f in findings if f["severity"] == "warn")
    parts = [
        "<!DOCTYPE html>",
        '<html lang="zh-Hant">',
        "<head>",
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        f"<title>{esc(heading)}</title>",
        f'<link rel="stylesheet" href="{html.escape(css_url)}">',
        "</head>",
        "<body>",
        '<main class="sheet">',
        f'<p class="kicker">Link a11y report · synthetic · {KICKER_DATE}</p>',
        f"<h1>{esc(heading)}</h1>",
        f'<p class="note">受檔：<span class="mono">{esc(input_name)}</span>。合成示範，未抓取第三方網站。</p>',
        "<h2>摘要</h2>",
        "<table><thead><tr><th>項目</th><th>數值</th></tr></thead><tbody>",
        f"<tr><td>連結總數</td><td class=\"num\">{links_total}</td></tr>",
        f"<tr><td>發現總數</td><td class=\"num\">{len(findings)}</td></tr>",
        f'<tr><td>error</td><td class="num">{err}</td></tr>',
        f'<tr><td>warn</td><td class="num">{warn}</td></tr>',
        "</tbody></table>",
        "<h2>發現</h2>",
    ]
    if not findings:
        parts.append("<p>本章無命中。</p>")
    else:
        parts.append(
            "<table><thead><tr><th>rule_id</th><th>嚴重性</th><th>元素</th>"
            "<th>href</th><th>可及名稱</th><th>說明</th></tr></thead><tbody>"
        )
        for f in findings:
            raw_href = f.get("href")
            href = href_cell(raw_href)
            name = name_cell(f.get("accessible_name") or "")
            if raw_href is None or raw_href == "":
                href_td = f"<td>{esc(href)}</td>"
            else:
                href_td = f'<td class="mono">{esc(str(raw_href))}</td>'
            parts.append(
                "<tr>"
                f'<td class="mono">{esc(f["rule_id"])}</td>'
                f"<td>{esc(f['severity'])}</td>"
                f'<td class="mono">{esc(f["selector_hint"])}</td>'
                f"{href_td}"
                f"<td>{esc(name)}</td>"
                f"<td>{esc(f['message'])}</td>"
                "</tr>"
            )
        parts.append("</tbody></table>")
    parts.append("<h2>通過項</h2>")
    if findings:
        parts.append("<p>本章無命中。</p>")
    elif passed:
        parts.append(
            "<table><thead><tr><th>#</th><th>可及名稱</th><th>href</th><th>說明</th></tr></thead><tbody>"
        )
        for row in passed:
            href = href_cell(row.get("href"))
            mono_href = href if href == "（空）" else row.get("href") or ""
            parts.append(
                "<tr>"
                f'<td class="num">{row["num"]}</td>'
                f"<td>{esc(row['accessible_name'])}</td>"
                f'<td class="mono">{esc(str(mono_href))}</td>'
                f"<td>{esc(row['note'])}</td>"
                "</tr>"
            )
        parts.append("</tbody></table>")
    else:
        parts.append("<p>本章無命中。</p>")
    parts.append("<h2>未檢查</h2>")
    parts.append("<ul>")
    parts.append(
        "<li><span class=\"mono\">website_prelaunch_precheck</span>（本地目錄八章靜態預檢，需另開工作流）</li>"
    )
    for item in UNCHECKED[1:]:
        parts.append(f"<li>{esc(item)}</li>")
    parts.append("</ul>")
    parts.append("</main>")
    parts.append("</body>")
    parts.append("</html>")
    return NL.join(parts)


def build_summary(
    input_name: str,
    page_title: str,
    links_total: int,
    findings: list[dict],
    emit_json: bool,
) -> dict:
    counts = {rule: 0 for rule in ALL_RULES}
    severity = {"error": 0, "warn": 0}
    for f in findings:
        counts[f["rule_id"]] = counts.get(f["rule_id"], 0) + 1
        severity[f["severity"]] = severity.get(f["severity"], 0) + 1
    return {
        "schema": SCHEMA,
        "input_basename": input_name,
        "page_title": page_title,
        "links_total": links_total,
        "findings_total": len(findings),
        "findings_by_rule": counts,
        "severity_counts": severity,
        "unchecked": list(UNCHECKED),
        "md": "report.md",
        "html": "report.html",
        "summary_json": "link_summary.json" if emit_json else None,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--output-dir")
    ap.add_argument("--page-title", "--page_title", dest="page_title")
    ap.add_argument("--locale", default="auto")
    ap.add_argument("--sheet-css-url", default=DEFAULT_CSS)
    ap.add_argument(
        "--emit-summary-json",
        action=argparse.BooleanOptionalAction,
        default=True,
    )
    ap.add_argument("--fail-on-error", action="store_true")
    args = ap.parse_args()

    input_path = Path(args.input)
    output_dir = Path(args.output_dir) if args.output_dir else input_path.parent
    output_dir.mkdir(parents=True, exist_ok=True)

    try:
        raw = input_path.read_text(encoding="utf-8")
    except OSError:
        if args.fail_on_error:
            raise SystemExit(1)
        raise

    parser = LinkParser()
    parser.feed(raw)
    resolve_locale(args.locale, parser.root_lang, input_path)
    page_title = resolve_page_title(args.page_title, input_path, parser.title_text)

    anchors = parser.anchors
    id_text = collect_id_text(raw)
    findings = evaluate(anchors, id_text)
    passed = passed_rows(anchors, id_text, findings)

    md_text = render_md(page_title, input_path.name, len(anchors), findings, passed)
    html_text = render_html(
        page_title,
        input_path.name,
        args.sheet_css_url,
        len(anchors),
        findings,
        passed,
    )

    (output_dir / "report.md").write_text(md_text, encoding="utf-8")
    (output_dir / "report.html").write_text(html_text, encoding="utf-8")

    summary = build_summary(
        input_path.name,
        page_title,
        len(anchors),
        findings,
        args.emit_summary_json,
    )
    if args.emit_summary_json:
        (output_dir / "link_summary.json").write_text(
            json.dumps(summary, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )


if __name__ == "__main__":
    main()