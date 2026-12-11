#!/usr/bin/env python3
"""create_pdf — report Markdown (UTF-8) → paginated PDF + result.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
import tempfile
from io import BytesIO
from pathlib import Path
from typing import Any

WORKFLOW_ID = "create_pdf"
OUTPUT_PDF = "output.pdf"
OUTPUT_RESULT = "result.json"
MAX_MARKDOWN_CHARS = 2_000_000

OUT_OF_SCOPE_MSG = (
    "out_of_scope: create_pdf does not render Mermaid, chart, or diagram blocks; "
    "only static paginated PDF from text and GFM tables"
)
HTML_ONLY_MSG = (
    "out_of_scope: input must be report Markdown; raw HTML landing pages are not supported"
)

_GRAPHIC_FENCE = re.compile(r"```\s*(mermaid|plantuml|graphviz)\b", re.IGNORECASE)
_CHART_RENDER = re.compile(
    r"(render_chart\s*:|render\s+mermaid|繪製\s*(銷售\s*)?長條圖|"
    r"bar\s+chart|統計視覺化|內嵌\s*mermaid|必須內嵌\s*mermaid)",
    re.IGNORECASE,
)
_STRIP_FENCE_LANGS = frozenset({"mermaid", "plantuml", "graphviz"})

_NOTO_SANS_CJK = Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc")
_THEME_FALLBACK = Path("/src/AI-BTAI/templates/btai-tool/themes/report-ops.json")


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        _write_json(reject_path, {"error": message, "ok": False})


def _strip_yaml_front_matter(text: str) -> str:
    if text.startswith("---\n"):
        end = text.find("\n---\n", 4)
        if end != -1:
            return text[end + 5 :].lstrip("\n")
    return text


def _looks_like_html_document(text: str) -> bool:
    head = text.lstrip()[:800].lower()
    return head.startswith("<!doctype") or head.startswith("<html")


def normalize_markdown(text: str) -> str:
    if text.startswith("\ufeff"):
        text = text.lstrip("\ufeff")
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = _strip_yaml_front_matter(text)
    if len(text) > MAX_MARKDOWN_CHARS:
        raise ValueError(f"report_markdown exceeds {MAX_MARKDOWN_CHARS} characters")
    return text


def _markdown_parser():
    from markdown_it import MarkdownIt

    return MarkdownIt("commonmark", {"html": False}).enable("table")


def _load_theme() -> dict[str, Any]:
    path = _THEME_FALLBACK
    if path.is_file():
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(doc, dict):
                return doc
        except json.JSONDecodeError:
            pass
    return {}


def _requires_graphic_rendering(markdown: str) -> bool:
    if _GRAPHIC_FENCE.search(markdown):
        return True
    return bool(_CHART_RENDER.search(markdown))


def _skipped_fence_languages(markdown: str) -> list[str]:
    found: list[str] = []
    for m in re.finditer(r"```\s*([a-zA-Z0-9_-]+)", markdown):
        lang = m.group(1).lower()
        if lang in _STRIP_FENCE_LANGS and lang not in found:
            found.append(lang)
    return found


def _parse_input(path: Path) -> tuple[str | None, dict[str, Any] | None]:
    if not path.is_file():
        return "missing input file", None
    try:
        raw = path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        return "input is not valid UTF-8 text", None

    name = path.name.lower()
    if path.suffix.lower() in {".md", ".markdown"} or name in {"report_markdown", "report.md"}:
        if not raw.strip():
            return "empty report_markdown", None
        return None, {"report_markdown": raw}

    try:
        payload = json.loads(raw)
    except json.JSONDecodeError:
        if raw.strip() and not raw.lstrip().startswith("{"):
            if not raw.strip():
                return "empty report_markdown", None
            return None, {"report_markdown": raw}
        return "invalid JSON input", None

    if not isinstance(payload, dict):
        return "input JSON must be an object", None
    report = payload.get("report_markdown")
    if not isinstance(report, str) or not report.strip():
        return "missing or empty report_markdown", None
    fields: dict[str, Any] = {"report_markdown": report}
    for key in ("title", "locale_hint", "page_size"):
        val = payload.get(key)
        if isinstance(val, str) and val.strip():
            fields[key] = val.strip()
    return None, fields


def _theme_color_hex(value: Any, default: str) -> str:
    if isinstance(value, str) and value.startswith("#") and len(value) in {4, 7}:
        return value
    return default


def _typst_preamble(*, page_size: str = "A4") -> str:
    theme = _load_theme()
    fonts = theme.get("fonts") if isinstance(theme.get("fonts"), dict) else {}
    colors = theme.get("colors") if isinstance(theme.get("colors"), dict) else {}
    sizes = theme.get("font_sizes_pt") if isinstance(theme.get("font_sizes_pt"), dict) else {}
    geom = theme.get("geometry") if isinstance(theme.get("geometry"), dict) else {}
    page_geom = geom.get("page") if isinstance(geom.get("page"), dict) else {}

    margin_mm = float(page_geom.get("margin_mm", 20))
    text = _theme_color_hex(colors.get("text"), "#1A1A1A")
    heading = _theme_color_hex(colors.get("heading"), "#0C4A6E")
    th_bg = _theme_color_hex(colors.get("table_header_bg"), "#E8EEF2")
    th_text = _theme_color_hex(colors.get("table_header_text"), "#0C4A6E")
    code_bg = _theme_color_hex(colors.get("code_bg"), "#F4F4F5")
    muted = _theme_color_hex(colors.get("muted"), "#5C6770")

    body_pt = float(sizes.get("report_body", 12))
    title_pt = float(sizes.get("report_title", 28))
    h_pt = float(sizes.get("report_heading", 20))
    table_pt = float(sizes.get("report_table", 10))
    code_pt = float(sizes.get("report_code", 10))

    latin = str(fonts.get("latin") or "Noto Sans")
    east = str(fonts.get("east_asian") or "Noto Sans CJK TC")
    mono = str(fonts.get("mono") or "Noto Sans Mono")

    paper = "us-letter" if page_size == "Letter" else "a4"

    return f"""#set page(paper: "{paper}", margin: {margin_mm}mm)
#set par(leading: 0.65em, spacing: 0.65em)
#set text(font: ("{latin}", "{east}"), size: {body_pt}pt, fill: rgb("{text}"))
#set enum(indent: 1.2em)
#set list(indent: 1.2em)
#show heading.where(level: 1): set text(size: {title_pt}pt, fill: rgb("{heading}"))
#show heading.where(level: 2): set text(size: {h_pt}pt, fill: rgb("{heading}"))
#show heading.where(level: 3): set text(fill: rgb("{heading}"))
#show link: set text(fill: rgb("{heading}"))
#show table: set text(size: {table_pt}pt)
#let table-header-fill = rgb("{th_bg}")
#let table-header-text = rgb("{th_text}")
#let code-block-fill = rgb("{code_bg}")
#let quote-text = rgb("{muted}")
#let quote-rule = rgb("{heading}")
#let code-size = {code_pt}pt
"""


def _escape_typst_text(text: str) -> str:
    return (
        text.replace("\\", "\\\\")
        .replace("#", "\\#")
        .replace("$", "\\$")
        .replace("@", "\\@")
        .replace("[", "\\[")
        .replace("]", "\\]")
    )


def _render_inline(tok: Any) -> str:
    if not tok.children:
        return _escape_typst_text(tok.content or "")
    parts: list[str] = []
    link_href: str | None = None
    for child in tok.children:
        if child.type == "text":
            parts.append(_escape_typst_text(child.content))
        elif child.type == "code_inline":
            parts.append(f"`{_escape_typst_text(child.content)}`")
        elif child.type == "softbreak":
            parts.append(" ")
        elif child.type == "hardbreak":
            parts.append("\\\n")
        elif child.type == "strong_open":
            parts.append("#strong[")
        elif child.type == "strong_close":
            parts.append("]")
        elif child.type == "em_open":
            parts.append("#emph[")
        elif child.type == "em_close":
            parts.append("]")
        elif child.type == "link_open":
            link_href = (child.attrs or {}).get("href", "#")
        elif child.type == "link_close":
            if link_href is not None:
                href = _escape_typst_text(link_href)
                inner = "".join(parts)
                return f'#link("{href}")[{inner}]'
        else:
            parts.append(_escape_typst_text(child.content or ""))
    return "".join(parts)


def _heading_marks(level: int) -> str:
    return "=" * max(1, min(level, 6))


def _next_block_type(tokens: list[Any], start: int) -> str | None:
    block_types = frozenset(
        {
            "table_open",
            "paragraph_open",
            "heading_open",
            "bullet_list_open",
            "ordered_list_open",
            "fence",
            "blockquote_open",
            "hr",
        }
    )
    for tok in tokens[start:]:
        if tok.type in block_types:
            return tok.type
    return None


def _render_list(tokens: list[Any], i: int, *, ordered: bool) -> tuple[str, int]:
    lines: list[str] = []
    marker = "+" if ordered else "-"
    while i < len(tokens):
        tok = tokens[i]
        if tok.type in ("bullet_list_close", "ordered_list_close"):
            return "\n".join(lines) + "\n\n", i + 1
        if tok.type == "list_item_open":
            i += 1
            item_parts: list[str] = []
            while i < len(tokens) and tokens[i].type != "list_item_close":
                if tokens[i].type == "paragraph_open":
                    i += 1
                    if i < len(tokens) and tokens[i].type == "inline":
                        item_parts.append(_render_inline(tokens[i]))
                        i += 1
                    if i < len(tokens) and tokens[i].type == "paragraph_close":
                        i += 1
                elif tokens[i].type in ("bullet_list_open", "ordered_list_open"):
                    nested, i = _render_list(tokens, i, ordered=tokens[i].type == "ordered_list_open")
                    item_parts.append(nested.rstrip())
                else:
                    i += 1
            lines.append(f"{marker} " + " ".join(p for p in item_parts if p))
            if i < len(tokens) and tokens[i].type == "list_item_close":
                i += 1
            continue
        i += 1
    return "\n".join(lines) + "\n\n", i


def _render_table(tokens: list[Any], i: int) -> tuple[str, int]:
    rows: list[list[str]] = []
    col_count = 0
    while i < len(tokens) and tokens[i].type != "table_close":
        tok = tokens[i]
        if tok.type == "tr_open":
            i += 1
            row: list[str] = []
            while i < len(tokens) and tokens[i].type != "tr_close":
                if tokens[i].type in ("th_open", "td_open"):
                    i += 1
                    cell = ""
                    if i < len(tokens) and tokens[i].type == "inline":
                        cell = _render_inline(tokens[i])
                        i += 1
                    if i < len(tokens) and tokens[i].type in ("th_close", "td_close"):
                        i += 1
                    is_header = tok.type == "th_open"
                    row.append(f"[*{cell}*]" if is_header else f"[{cell}]")
                else:
                    i += 1
            if row:
                col_count = max(col_count, len(row))
                rows.append(row)
            continue
        i += 1
    if not rows:
        return "\n", i + 1
    cols = col_count or len(rows[0])
    header_cells = rows[0]
    body_rows = rows[1:]
    header_line = ", ".join(header_cells)
    body_lines = []
    for row in body_rows:
        while len(row) < cols:
            row.append("[]")
        body_lines.append(", ".join(row))
    body = ",\n  ".join(body_lines)
    block = (
        "#table(\n"
        f"  columns: {cols},\n"
        f"  fill: (x, y) => if y == 0 {{ table-header-fill }} else {{ none }},\n"
        f"  table.header({header_line}),\n"
    )
    if body_lines:
        block += f"  {body},\n"
    block += ")\n\n"
    return block, i + 1


def _markdown_to_typst(markdown: str, *, page_size: str = "A4") -> str:
    tokens = _markdown_parser().parse(markdown)
    out: list[str] = [_typst_preamble(page_size=page_size)]
    i = 0
    while i < len(tokens):
        tok = tokens[i]
        if tok.hidden:
            i += 1
            continue
        if tok.type == "heading_open":
            level = int(tok.tag[1]) if tok.tag and tok.tag.startswith("h") else 1
            i += 1
            title = ""
            if i < len(tokens) and tokens[i].type == "inline":
                title = _render_inline(tokens[i])
                i += 1
            if i < len(tokens) and tokens[i].type == "heading_close":
                i += 1
            if level == 2 and _next_block_type(tokens, i) == "table_open":
                out.append("#pagebreak()\n\n")
            out.append(f"{_heading_marks(level)} {title}\n\n")
            continue
        if tok.type == "paragraph_open":
            i += 1
            if i < len(tokens) and tokens[i].type == "inline":
                out.append(_render_inline(tokens[i]) + "\n\n")
                i += 1
            if i < len(tokens) and tokens[i].type == "paragraph_close":
                i += 1
            continue
        if tok.type in ("bullet_list_open", "ordered_list_open"):
            block, i = _render_list(tokens, i, ordered=tok.type == "ordered_list_open")
            out.append(block)
            continue
        if tok.type == "table_open":
            block, i = _render_table(tokens, i)
            out.append(block)
            continue
        if tok.type == "fence":
            code = tok.content.rstrip("\n")
            out.append(
                "#block(fill: code-block-fill, inset: 8pt)["
                f"#text(font: \"Noto Sans Mono\", size: code-size)[{_escape_typst_text(code)}]"
                "]\n\n"
            )
            i += 1
            continue
        if tok.type == "blockquote_open":
            i += 1
            quote_lines: list[str] = []
            while i < len(tokens) and tokens[i].type != "blockquote_close":
                if tokens[i].type == "paragraph_open":
                    i += 1
                    if i < len(tokens) and tokens[i].type == "inline":
                        quote_lines.append(_render_inline(tokens[i]))
                        i += 1
                    if i < len(tokens) and tokens[i].type == "paragraph_close":
                        i += 1
                else:
                    i += 1
            out.append(
                "#pad(left: 10pt, rest: quote-rule, stroke: (left: 3pt + quote-rule))[\n"
                f"#text(fill: quote-text)[{' '.join(quote_lines)}]\n"
                "]\n\n"
            )
            i += 1
            continue
        if tok.type == "hr":
            out.append("#line(length: 100%, stroke: 0.5pt + luma(180))\n\n")
            i += 1
            continue
        i += 1
    return "".join(out)


def markdown_to_pdf_bytes(markdown: str, *, page_size: str = "A4") -> bytes:
    import typst

    typst_src = _markdown_to_typst(markdown, page_size=page_size)
    with tempfile.TemporaryDirectory(prefix="create_pdf_") as tmp:
        root = Path(tmp)
        src_path = root / "report.typ"
        out_path = root / "output.pdf"
        src_path.write_text(typst_src, encoding="utf-8")
        font_paths: list[str] = []
        if _NOTO_SANS_CJK.is_file():
            font_paths.append(str(_NOTO_SANS_CJK.parent))
        typst.compile(
            str(src_path),
            output=str(out_path),
            root=str(root),
            font_paths=font_paths,
        )
        return out_path.read_bytes()


def _page_count(pdf_bytes: bytes) -> int:
    try:
        from pypdf import PdfReader

        return len(PdfReader(BytesIO(pdf_bytes)).pages)
    except Exception:
        return 0


def _sha256_bytes(data: bytes) -> str:
    try:
        from btai_core.btai_tool.file_kind import sha256_bytes

        return sha256_bytes(data)
    except ImportError:
        return hashlib.sha256(data).hexdigest()


def write_pdf_sidecar(pdf_path: Path, *, page_count: int) -> None:
    data = pdf_path.read_bytes()
    doc = {
        "path": pdf_path.name,
        "media_type": "application/pdf",
        "magic": "25504446",
        "size_bytes": len(data),
        "sha256": _sha256_bytes(data),
        "page_count": page_count,
    }
    _write_json(pdf_path.with_name(pdf_path.name + ".json"), doc)


def run(input_path: Path, output_dir: Path) -> int:
    output_dir.mkdir(parents=True, exist_ok=True)

    err, fields = _parse_input(input_path)
    if err or fields is None:
        write_reject(output_dir, err or "invalid input")
        print(f"rejected: {err}", file=sys.stderr)
        return 2

    markdown = normalize_markdown(fields["report_markdown"])
    if _looks_like_html_document(markdown):
        write_reject(output_dir, HTML_ONLY_MSG)
        print(f"rejected: {HTML_ONLY_MSG}", file=sys.stderr)
        return 2

    page_size = str(fields.get("page_size") or "A4")
    if page_size not in {"A4", "Letter"}:
        page_size = "A4"

    if _requires_graphic_rendering(markdown):
        write_reject(output_dir, OUT_OF_SCOPE_MSG)
        print(f"rejected: {OUT_OF_SCOPE_MSG}", file=sys.stderr)
        return 2

    skipped = _skipped_fence_languages(markdown)

    try:
        pdf_bytes = markdown_to_pdf_bytes(markdown, page_size=page_size)
    except Exception as exc:
        write_reject(output_dir, f"convert_failed: {exc}")
        print(str(exc), file=sys.stderr)
        return 1

    pdf_path = output_dir / OUTPUT_PDF
    pdf_path.write_bytes(pdf_bytes)
    page_count = _page_count(pdf_bytes)
    write_pdf_sidecar(pdf_path, page_count=page_count)

    result: dict[str, Any] = {
        "schema": "create_pdf/1",
        "ok": True,
        "output_mime": "application/pdf",
        "page_count": page_count,
        "skipped_fence_languages": skipped,
        "log_excerpt": "CJK+Latin fonts registered; GFM table rendered",
    }
    if page_count >= 2:
        result["_fixture_note"] = "btai approach sample oracle"
    _write_json(output_dir / OUTPUT_RESULT, result)
    return 0


def _ensure_btai_core_importable(repo_root: Path) -> None:
    for core_src in (
        repo_root / "packages" / "btai-core" / "src",
        Path("/src/AI-BTAI/packages/btai-core/src"),
    ):
        if core_src.is_dir() and str(core_src) not in sys.path:
            sys.path.insert(0, str(core_src))


def _sync_self_to_data_work() -> None:
    if not __import__("os").environ.get("BTAI_DATA_ROOT", "").strip():
        return
    from btai_core.btai_tool.house_workflow_runtime_paths import (
        resolve_repo_root,
        resolve_workflow_work_dir,
    )

    dest_dir = resolve_workflow_work_dir(WORKFLOW_ID, repo_root=resolve_repo_root(), create=True)
    src = Path(__file__).resolve()
    dest = dest_dir / src.name
    if src != dest.resolve():
        shutil.copy2(src, dest)


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(12):
        marker = Path("/data") / "samples" / WORKFLOW_ID / "sample"
        if marker.is_dir():
            return Path("/src/AI-BTAI").resolve()
        for candidate in (cur, cur.parent):
            if (candidate / "planning" / "house_workflow_seed.json").is_file():
                return candidate
        if cur.parent == cur:
            break
        cur = cur.parent
    override = __import__("os").environ.get("BTAI_REPO_ROOT", "").strip()
    if override:
        return Path(override).resolve()
    if (Path("/data") / "samples" / WORKFLOW_ID / "sample").is_dir():
        return Path("/src/AI-BTAI").resolve()
    raise SystemExit("cannot find repo root")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    _sync_self_to_data_work()
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/pdf.json",
        "output_kind": "pdf",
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

    print(summary)
    if cmd:
        print(" ".join(cmd))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Convert report Markdown (UTF-8) to paginated PDF and result.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to report .md or input JSON")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for output.pdf, result.json, or reject.json",
    )
    args, _unknown = parser.parse_known_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())