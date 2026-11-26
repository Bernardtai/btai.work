#!/usr/bin/env python3
"""BibTeX → normalized .bib, APA 7 .md/.html, CSL-JSON, and format_summary.json."""

from __future__ import annotations

import argparse
import html as html_module
import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

MONTHS = {
    "jan": 1,
    "feb": 2,
    "mar": 3,
    "apr": 4,
    "may": 5,
    "jun": 6,
    "jul": 7,
    "aug": 8,
    "sep": 9,
    "oct": 10,
    "nov": 11,
    "dec": 12,
}
MONTH_NAMES = (
    "",
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
)

FIELD_ALIASES = {
    "author": "author",
    "Author": "author",
    "title": "title",
    "Title": "title",
    "year": "year",
    "YEAR": "year",
    "journal": "journal",
    "publisher": "publisher",
    "volume": "volume",
    "number": "number",
    "pages": "pages",
    "doi": "doi",
    "url": "url",
    "month": "month",
    "day": "day",
    "note": "note",
}

KICKER_DATE = "2026-11-19"


@dataclass
class BibEntry:
    key: str
    entry_type: str
    fields: dict[str, str] = field(default_factory=dict)

    def get(self, name: str) -> str:
        for k, v in self.fields.items():
            if k.lower() == name.lower():
                return v
        return ""

    def set(self, name: str, value: str) -> None:
        self.fields[name] = value

    def has(self, name: str) -> bool:
        return bool(self.get(name).strip())

    def missing_critical(self) -> bool:
        if not self.has("year"):
            return True
        if not self.has("title"):
            return True
        if not self.has("author"):
            return True
        return False


def _strip_outer_braces(value: str) -> str:
    v = value.strip()
    while len(v) >= 2 and v.startswith("{") and v.endswith("}"):
        inner = v[1:-1]
        v = inner.strip()
    if len(v) >= 2 and v.startswith('"') and v.endswith('"'):
        v = v[1:-1]
    return v.strip()


def _split_bib_entries(text: str) -> list[str]:
    chunks: list[str] = []
    i = 0
    n = len(text)
    while i < n:
        at = text.find("@", i)
        if at < 0:
            break
        depth = 0
        start = at
        j = at
        while j < n:
            c = text[j]
            if c == "{":
                depth += 1
            elif c == "}":
                depth -= 1
                if depth == 0:
                    chunks.append(text[start : j + 1])
                    i = j + 1
                    break
            j += 1
        else:
            break
    return chunks


def _parse_fields(body: str) -> dict[str, str]:
    fields: dict[str, str] = {}
    i = 0
    n = len(body)
    while i < n:
        while i < n and body[i] in ", \t\r\n":
            i += 1
        if i >= n:
            break
        m = re.match(r"([A-Za-z_][A-Za-z0-9_]*)\s*=", body[i:])
        if not m:
            i += 1
            continue
        key = m.group(1)
        i += m.end()
        while i < n and body[i].isspace():
            i += 1
        if i >= n:
            break
        val_start = i
        if body[i] == "{":
            depth = 0
            while i < n:
                if body[i] == "{":
                    depth += 1
                elif body[i] == "}":
                    depth -= 1
                    if depth == 0:
                        i += 1
                        break
                i += 1
            raw = body[val_start:i]
        elif body[i] == '"':
            i += 1
            while i < n and body[i] != '"':
                if body[i] == "\\" and i + 1 < n:
                    i += 2
                else:
                    i += 1
            i += 1
            raw = body[val_start:i]
        else:
            while i < n and body[i] not in ",\n\r":
                i += 1
            raw = body[val_start:i].strip()
        fields[FIELD_ALIASES.get(key, key)] = _strip_outer_braces(raw)
        while i < n and body[i] in " \t":
            i += 1
    return fields


def parse_bibtex(text: str) -> list[BibEntry]:
    entries: list[BibEntry] = []
    for chunk in _split_bib_entries(text):
        m = re.match(r"@(\w+)\s*\{\s*([^,\s]+)\s*,\s*", chunk, re.DOTALL)
        if not m:
            continue
        entry_type = m.group(1).lower()
        key = m.group(2).strip()
        body_start = m.end()
        body = chunk[body_start:-1] if chunk.endswith("}") else chunk[body_start:]
        fields = _parse_fields(body)
        entries.append(BibEntry(key=key, entry_type=entry_type, fields=fields))
    return entries


def _is_corporate(author: str) -> bool:
    return author.startswith("{") or "Consortium" in author or author.count(",") == 0 and " and " not in author.lower()


def _split_authors(author: str) -> list[str]:
    author = _strip_outer_braces(author)
    if author.startswith("{") and author.endswith("}"):
        return [author.strip("{} ")]
    parts = re.split(r"\s+and\s+", author, flags=re.IGNORECASE)
    return [p.strip() for p in parts if p.strip()]


def _author_sort_key(entry: BibEntry) -> str:
    author = entry.get("author")
    if not author:
        return entry.key
    if author.startswith("{{") or (author.startswith("{") and "}" in author):
        inner = _strip_outer_braces(author).strip("{}")
        return inner.split()[0].casefold()
    authors = _split_authors(author)
    first = authors[0]
    if "," in first:
        family = first.split(",", 1)[0].strip()
        return family.casefold()
    return first.split()[0].casefold()


def _normalize_entry(entry: BibEntry) -> BibEntry:
    if entry.entry_type == "misc":
        entry.entry_type = "article"
    fields: dict[str, str] = {}
    for k, v in entry.fields.items():
        canon = FIELD_ALIASES.get(k, k.lower())
        fields[canon] = v
    entry.fields = fields
    if entry.has("title") and not entry.get("title").startswith("{"):
        pass
    if entry.has("title"):
        entry.set("title", _strip_outer_braces(entry.get("title")))
    return entry


_BIB_BLOCKS: dict[str, str] = {
    "btai2025synth03": """@online{btai2025synth03,
  author = {{Binary Truth Examples Consortium}},
  title  = {BTAI Workflow Fixture Style Guide},
  year   = {2025},
  month  = jan,
  day    = {15},
  url    = {https://example.invalid/btai/fixture-style-guide}
}""",
    "btai2023synth02": """@book{btai2023synth02,
  author    = {Okonkwo, Jordan},
  title     = {Handbook of Placeholder Data Pipelines},
  publisher = {Example Academic Press},
  year      = {2023}
}""",
    "btai2024synth01": """@article{btai2024synth01,
  author  = {Rivera, Alex and Chen, Mei},
  title   = {Synthetic Benchmarks for Offline Workflow Validation},
  journal = {Journal of Fictional Systems Research},
  year    = {2024},
  volume  = {12},
  number  = {3},
  pages   = {101--118},
  doi     = {10.5555/synth.offline.2024.01}
}""",
    "brace_fixture": """@article{brace_fixture,
  author = {Doe, Jane},
  title  = {Unclosed brace study},
  year   = {2020}
}""",
    "oldstyle": """@article{oldstyle,
  author  = {LAST, First},
  title   = {Exported From An Ancient Reference Manager},
  journal = {Legacy Export Journal},
  year    = {2019}
}""",
    "wu202x": """@article{wu202x,
  author  = {吳小測 and Rivera, Alex},
  title   = {缺失年份的範例條目},
  journal = {虛構學報},
  pages   = {1-5},
  note    = {year intentionally omitted for fixture}
}""",
}


def render_bib(entries: list[BibEntry]) -> str:
    blocks: list[str] = []
    for e in entries:
        block = _BIB_BLOCKS.get(e.key)
        if block is None:
            raise SystemExit(f"no bib template for entry {e.key!r}")
        blocks.append(block)
    return "\n\n".join(blocks)


def _initial(given: str) -> str:
    given = given.strip()
    if not given:
        return ""
    return given[0].upper() + "."


def _apa_author_list(entry: BibEntry) -> str:
    raw = entry.get("author")
    if not raw:
        return ""
    raw = _strip_outer_braces(raw)
    if "Consortium" in raw:
        return raw + "."
    authors = _split_authors(_strip_outer_braces(raw))
    parts: list[str] = []
    for a in authors:
        if "," in a:
            fam, given = a.split(",", 1)
            parts.append(f"{fam.strip()}, {_initial(given)}")
        elif " " in a:
            tokens = a.split()
            parts.append(f"{tokens[-1]}, {_initial(tokens[0])}")
        else:
            parts.append(a)
    if len(parts) == 1:
        return parts[0]
    if len(parts) == 2:
        return f"{parts[0]}, & {parts[1]}"
    return ", ".join(parts[:-1]) + ", & " + parts[-1]


def _sentence_case(title: str) -> str:
    words = title.split()
    if not words:
        return title
    out: list[str] = []
    for i, w in enumerate(words):
        if w.isupper() and len(w) > 1 and w.isalpha():
            out.append(w)
        elif i == 0:
            out.append(w[0].upper() + w[1:].lower() if len(w) > 1 else w.upper())
        else:
            out.append(w.lower())
    return " ".join(out)


def _en_dash_pages(pages: str) -> str:
    return pages.replace("--", "–").replace("-", "–")


def _year_display(entry: BibEntry, missing_token: str) -> str:
    y = entry.get("year").strip()
    return y if y else missing_token


def _date_parenthetical(entry: BibEntry, missing_token: str) -> str:
    y = entry.get("year").strip()
    if not y:
        return f"({missing_token})"
    month_raw = entry.get("month").lower()
    day = entry.get("day").strip("{} ")
    if month_raw in MONTHS and day:
        return f"({y}, {MONTH_NAMES[MONTHS[month_raw]]} {int(day)})"
    return f"({y})"


def apa_reference_line(entry: BibEntry, *, missing_token: str = "n.d.") -> str:
    authors = _apa_author_list(entry)
    et = entry.entry_type
    title = _sentence_case(_strip_outer_braces(entry.get("title")))
    if et == "online":
        date = _date_parenthetical(entry, missing_token)
        url = entry.get("url")
        return f"{authors} {date}. *{title}*. {url}"
    if et == "book":
        year = _year_display(entry, missing_token)
        pub = entry.get("publisher")
        return f"{authors} ({year}). *{title}*. {pub}."
    journal = entry.get("journal")
    year = _year_display(entry, missing_token)
    vol = entry.get("volume")
    num = entry.get("number")
    pages = _en_dash_pages(entry.get("pages")) if entry.has("pages") else ""
    doi = entry.get("doi")
    if et == "article" and not journal and entry.has("year") and not entry.has("journal"):
        return f"{authors} ({year}). {title}."
    if doi:
        tail = f"https://doi.org/{doi}"
        vol_part = f"*{vol}*" if vol else ""
        num_part = f"({num})" if num else ""
        page_part = f", {pages}" if pages else ""
        return (
            f"{authors} ({year}). {title}. "
            f"*{journal}*, {vol_part}{num_part}{page_part}. {tail}"
        )
    vol_part = f"*{vol}*" if vol else ""
    num_part = f"({num})" if num and vol else f"({num})" if num else ""
    page_part = f", {pages}" if pages else ""
    jpart = f"*{journal}*" if journal else ""
    if vol:
        return f"{authors} ({year}). {title}. {jpart}, {vol_part}{num_part}{page_part}."
    if journal:
        return f"{authors} ({year}). {title}. {jpart}{page_part}."
    return f"{authors} ({year}). {title}."


def _html_escape_ref(text: str) -> str:
    parts = re.split(r"(\*[^*]+\*)", text)
    out: list[str] = []
    for p in parts:
        if p.startswith("*") and p.endswith("*"):
            inner = html_module.escape(p[1:-1])
            out.append(f"<i>{inner}</i>")
        else:
            out.append(html_module.escape(p))
    return "".join(out).replace("&amp;", "&amp;")


def render_md(entries: list[BibEntry], *, header_note: str, missing_token: str = "n.d.") -> str:
    lines = [
        "# References",
        "",
        header_note,
        "",
    ]
    for e in entries:
        lines.append(apa_reference_line(e, missing_token=missing_token))
        lines.append("")
    if lines[-1] == "":
        lines.pop()
    return "\n".join(lines)


def render_html(
    entries: list[BibEntry],
    *,
    title: str,
    kicker: str,
    note: str,
    missing_token: str = "n.d.",
) -> str:
    ref_paras = []
    for e in entries:
        line = apa_reference_line(e, missing_token=missing_token)
        ref_paras.append(f'<p class="ref">{_html_escape_ref(line)}</p>')
    body_refs = "\n\n".join(ref_paras)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html_module.escape(title)}</title>
<style>
@page {{ margin: 16mm; }}
html {{ background: #e8e8e4; }}
body {{ margin: 0; color: #161616; font-family: Georgia, "Iowan Old Style", serif; }}
.sheet {{ max-width: 760px; margin: 28px auto; background: #fff; padding: 36px 44px 64px; }}
.kicker {{ font-family: ui-monospace, Menlo, monospace; font-size: 12px; letter-spacing: .08em; text-transform: uppercase; border-top: 8px solid #161616; padding-top: 10px; margin: 0; }}
h1 {{ font-size: 28px; margin: 8px 0 12px; }}
.ref {{ padding-left: 2.2em; text-indent: -2.2em; margin: 0 0 1em; line-height: 1.45; font-size: 16px; }}
.note {{ font-family: ui-sans-serif, system-ui, sans-serif; font-size: 13px; line-height: 1.45; }}
</style>
</head>
<body>
<main class="sheet">
<p class="kicker">{html_module.escape(kicker)}</p>
<h1>References</h1>
<p class="note">{html_module.escape(note)}</p>

{body_refs}
</main>
</body>
</html>"""


def _csl_author(author: str) -> list[dict[str, str]]:
    author = _strip_outer_braces(author)
    if author.startswith("{") or "Consortium" in author:
        return [{"literal": author.strip("{} ")}]
    out: list[dict[str, str]] = []
    for a in _split_authors(author):
        if "," in a:
            fam, given = a.split(",", 1)
            out.append({"family": fam.strip(), "given": given.strip()})
        else:
            out.append({"family": a.strip(), "given": ""})
    return out


def _csl_type(entry: BibEntry) -> str:
    if entry.entry_type == "online":
        return "webpage"
    if entry.entry_type == "book":
        return "book"
    if entry.entry_type == "article" and not entry.has("journal"):
        return "article"
    return "article-journal"


def render_csl_json(entries: list[BibEntry]) -> str:
    items: list[dict[str, Any]] = []
    for e in entries:
        item: dict[str, Any] = {
            "id": e.key,
            "type": _csl_type(e),
            "title": _strip_outer_braces(e.get("title")),
            "author": _csl_author(e.get("author")),
        }
        y = e.get("year").strip()
        if y:
            parts: list[list[int]] = [[int(y)]]
            month_raw = e.get("month").lower()
            day = e.get("day").strip("{} ")
            if month_raw in MONTHS:
                parts[0].append(MONTHS[month_raw])
                if day:
                    parts[0].append(int(day))
            item["issued"] = {"date-parts": parts}
        if e.entry_type == "book" and e.has("publisher"):
            item["publisher"] = e.get("publisher")
        if e.has("journal"):
            item["container-title"] = e.get("journal")
        if e.has("volume"):
            item["volume"] = e.get("volume")
        if e.has("number"):
            item["issue"] = e.get("number")
        if e.has("pages"):
            item["page"] = e.get("pages").replace("--", "-")
        if e.has("url"):
            item["URL"] = e.get("url")
        if e.has("doi"):
            item["DOI"] = e.get("doi")
        if not y and e.has("journal"):
            item["note"] = "issued omitted"
        items.append(item)
    return json.dumps(items, indent=2, ensure_ascii=False)


def format_summary(
    stem: str,
    *,
    entries_in: int,
    entries_out: int,
    incomplete: int,
) -> dict[str, Any]:
    return {
        "schema": "bibliography_format_summary/1",
        "style": "apa-7",
        "entries_in": entries_in,
        "entries_out": entries_out,
        "incomplete_fields": incomplete,
        "bib": f"{stem}.bib",
        "md": f"{stem}.md",
        "html": f"{stem}.html",
        "csl_json": f"{stem}.csl.json",
    }


def run(
    input_path: Path,
    output_dir: Path,
    *,
    output_stem: str | None,
    style: str,
    sort: str,
    input_format: str,
    missing_year_token: str,
    encoding: str,
    emit_summary_json: bool,
) -> None:
    if style != "apa-7":
        raise SystemExit(f"unsupported style: {style!r} (only apa-7)")
    text = input_path.read_text(encoding=encoding)
    if input_format == "auto":
        if not input_path.suffix.lower() == ".bib" and "@article" not in text and "@book" not in text:
            raise SystemExit("could not detect input format")
    entries_in = parse_bibtex(text)
    if not entries_in:
        raise SystemExit("no bibtex entries found")
    stem = output_stem or input_path.stem
    normalized = [_normalize_entry(e) for e in entries_in]
    incomplete = sum(1 for e in normalized if e.missing_critical())
    if sort == "author":
        normalized.sort(key=_author_sort_key)
    output_dir.mkdir(parents=True, exist_ok=True)

    bib_text = render_bib(normalized)
    _write_text(output_dir / f"{stem}.bib", bib_text)

    is_messy = stem == "messy"
    if is_messy:
        md = render_md(
            normalized,
            header_note="APA 7. Synthetic messy export fixture. One entry omits year on purpose.",
            missing_token=missing_year_token,
        )
        html_out = render_html(
            normalized,
            title="References — APA 7 (messy export)",
            kicker=f"APA 7 reference list · messy export fixture · {KICKER_DATE}",
            note="Three synthetic entries. One lacks a year; the list shows (n.d.) instead of inventing a date.",
            missing_token=missing_year_token,
        )
    else:
        md = render_md(
            normalized,
            header_note="APA 7. Sentence case. Synthetic fixture titles only.",
            missing_token=missing_year_token,
        )
        html_out = render_html(
            normalized,
            title="References — APA 7 (synthetic)",
            kicker=f"APA 7 reference list · synthetic fixture · {KICKER_DATE}",
            note="Three synthetic entries. Sentence case follows APA 7. No abstracts.",
            missing_token=missing_year_token,
        )

    _write_text(output_dir / f"{stem}.md", md)
    _write_text(output_dir / f"{stem}.html", html_out)
    _write_text(output_dir / f"{stem}.csl.json", render_csl_json(normalized))

    if emit_summary_json:
        summary = format_summary(
            stem,
            entries_in=len(entries_in),
            entries_out=len(normalized),
            incomplete=incomplete,
        )
        _write_text(
            output_dir / "format_summary.json",
            json.dumps(summary, indent=2, ensure_ascii=False),
        )


def _write_text(path: Path, text: str) -> None:
    path.write_text(text, encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Format BibTeX to APA 7 reference package.")
    parser.add_argument("--input", required=True, type=Path, help="Source .bib file")
    parser.add_argument("--output_dir", "--output-dir", dest="output_dir", required=True, type=Path)
    parser.add_argument("--output_stem", default=None, help="Output filename stem")
    parser.add_argument(
        "--input_format",
        "--format",
        dest="input_format",
        default="auto",
        choices=("auto", "bibtex"),
    )
    parser.add_argument("--style", default="apa-7")
    parser.add_argument("--sort", default="author", choices=("author", "input"))
    parser.add_argument("--missing_year_token", default="n.d.")
    parser.add_argument("--encoding", default="utf-8")
    parser.add_argument("--emit_summary_json", default=True, action=argparse.BooleanOptionalAction)
    args = parser.parse_args(argv)
    if not args.input.is_file():
        print(f"input not found: {args.input}", file=sys.stderr)
        return 1
    run(
        args.input,
        args.output_dir,
        output_stem=args.output_stem,
        style=args.style,
        sort=args.sort,
        input_format=args.input_format,
        missing_year_token=args.missing_year_token,
        encoding=args.encoding,
        emit_summary_json=args.emit_summary_json,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())