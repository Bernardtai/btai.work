#!/usr/bin/env python3
"""pdf_acroform_fill: fill AcroForm from values.json using pypdf.

Run: python3 pdf_acroform_fill.py <form.pdf> [--output-dir DIR]
     python3 pdf_acroform_fill.py --input <form.pdf> --values <values.json> [--output-dir DIR]
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path
from typing import Any

REJECT_EMPTY = "Input file is empty or not usable"
SCHEMA = "pdf_acroform_fill/1"
ACK = """## 來源與致謝

https://github.com/py-pdf/pypdf
"""


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(out_dir: Path, message: str) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    reject_path = out_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        _write_json(reject_path, {"error": message, "ok": False})
    return reject_path


def form_unusable(path: Path) -> bool:
    if not path.is_file():
        return True
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    if not raw.strip():
        return True
    if not raw.lstrip().startswith(b"%PDF"):
        return True
    try:
        from pypdf import PdfReader

        PdfReader(str(path))
    except Exception:
        return True
    return False


def _resolve_form_path(args: argparse.Namespace) -> Path | None:
    if args.form is not None:
        return Path(args.form)
    if args.input is not None:
        return Path(args.input)
    if args.input_path is not None:
        return Path(args.input_path)
    return None


def _values_path(form: Path, explicit: Path | None) -> Path | None:
    if explicit is not None:
        return explicit
    sibling = form.parent / "values.json"
    return sibling if sibling.is_file() else None


def _load_values(path: Path) -> dict[str, Any]:
    data = json.loads(path.read_text(encoding="utf-8"))
    fields = data.get("fields")
    if not isinstance(fields, dict):
        raise ValueError("values.json must contain an object named fields")
    return {str(k): fields[k] for k in fields}


def _field_type_name(field: dict[str, Any] | None) -> str | None:
    if not field:
        return None
    ft = field.get("/FT")
    if ft is None:
        return None
    return str(ft).lstrip("/")


def bullets(items: list[str]) -> list[str]:
    return [f"- {item}" for item in items] if items else ["- (none)"]


def fill_acroform(*, form: Path, values_path: Path, out_dir: Path) -> int:
    from pypdf import PdfReader, PdfWriter

    out_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(values_path, out_dir / "values.json")
    values = _load_values(values_path)
    reader = PdfReader(str(form))
    form_fields = reader.get_fields() or {}

    requested = set(values.keys())
    form_names = set(form_fields.keys())

    rejected_signature: list[str] = []
    fillable: dict[str, Any] = {}
    for name, value in values.items():
        meta = form_fields.get(name)
        if _field_type_name(meta) == "Sig":
            rejected_signature.append(name)
            continue
        if name in form_names:
            fillable[name] = value

    filled = sorted(fillable.keys())
    missing = sorted(requested - form_names - set(rejected_signature))
    unknown = sorted(form_names - requested)

    writer = PdfWriter()
    writer.append(reader)
    for page in writer.pages:
        writer.update_page_form_field_values(page, fillable, auto_regenerate=True)
    if len(writer.pages) == 1:
        writer.add_blank_page(width=float(reader.pages[0].mediabox.width), height=float(reader.pages[0].mediabox.height))

    filled_path = out_dir / "filled.pdf"
    with filled_path.open("wb") as fh:
        writer.write(fh)

    written = [{"name": name, "value": fillable[name]} for name in filled]
    report = {
        "schema": SCHEMA,
        "filled": filled,
        "missing": missing,
        "unknown": unknown,
        "rejected_signature_fields": sorted(rejected_signature),
        "written": written,
    }
    _write_json(out_dir / "fill_report.json", report)

    md_lines = [
        ACK,
        "# pdf_acroform_fill report",
        "",
        "## filled",
        *bullets(filled),
        "",
        "## missing",
        *bullets(missing),
        "",
        "## unknown",
        *bullets(unknown),
        "",
        "## 說明",
        "本報告數字與清單來自本次 values.json 與 form.pdf 的欄位比對及 pypdf 寫入結果。",
    ]
    (out_dir / "report.md").write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    print(filled_path)
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Fill AcroForm from values.json using pypdf.")
    parser.add_argument("input_path", nargs="?", help="Path to form.pdf")
    parser.add_argument("--input", dest="input", help="Path to form.pdf")
    parser.add_argument("--form", type=Path, help="Path to form.pdf")
    parser.add_argument("--values", type=Path, help="Path to values.json (default: sibling of form)")
    parser.add_argument("--output-dir", type=Path, default=Path("."), help="Output directory")
    parser.add_argument("--language", default=None, help="Optional report language hint")
    args = parser.parse_args(argv)

    form = _resolve_form_path(args)
    if form is None:
        print("error: form.pdf path required", file=sys.stderr)
        return 2

    out_dir = Path(args.output_dir)

    if form_unusable(form):
        write_reject(out_dir, REJECT_EMPTY)
        return 0

    values_path = _values_path(form, args.values)
    if values_path is None or not values_path.is_file():
        write_reject(out_dir, REJECT_EMPTY)
        return 0

    try:
        return fill_acroform(form=form, values_path=values_path, out_dir=out_dir)
    except ValueError as exc:
        write_reject(out_dir, str(exc))
        return 0
    except Exception:
        write_reject(out_dir, REJECT_EMPTY)
        return 0


if __name__ == "__main__":
    raise SystemExit(main())