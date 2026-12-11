#!/usr/bin/env python3
"""elf_ident_field - read one ELF e_ident identification field from a single file.

Usage:
    python elf_ident_field.py <elf_path> <field_name> [--out result.json]
                                                        [--report report.md]
                                                        [--lang zh-Hant]

Outputs:
    result.json  machine-readable result
                 {"ok": true, "field": "EI_CLASS", "index": 4, "raw": 2, "value": "ELFCLASS64"}
    report.md    short human-readable summary of the same computation

Only the 16-byte e_ident block is read. Program headers, section headers,
symbols, relocations and debug info are never parsed.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from typing import Any, Dict, List, Optional

E_IDENT_SIZE = 16
ELF_MAGIC = b"\x7fELF"
DEFAULT_LANGUAGE = "en"

# ---------------------------------------------------------------------------
# Language handling: the message language follows the user's language and the
# language of the data under inspection; it is never hardcoded to one locale.
# ---------------------------------------------------------------------------

MESSAGES: Dict[str, Dict[str, str]] = {
    "en": {
        "file_missing": "ELF file not found: {path}",
        "file_unreadable": "ELF file is not readable: {path}",
        "file_too_short": "File is shorter than the 16-byte e_ident block: {path} ({size} bytes)",
        "bad_magic": "Not an ELF file (bad magic): {path}",
        "unknown_field": "Unknown e_ident field name: {name}",
        "ok": "Read e_ident field {field} from {path}.",
        "report_title": "ELF identification field report",
        "label_file": "file",
        "label_field": "field",
        "label_index": "index",
        "label_raw": "raw",
        "label_value": "value",
        "label_error": "error",
    },
    "zh-Hant": {
        "file_missing": "\u627e\u4e0d\u5230 ELF \u6a94\u6848\uff1a{path}",
        "file_unreadable": "ELF \u6a94\u6848\u7121\u6cd5\u8b80\u53d6\uff1a{path}",
        "file_too_short": "\u6a94\u6848\u9577\u5ea6\u4e0d\u8db3 16 bytes \u7684 e_ident \u5340\u584a\uff1a{path}\uff08{size} bytes\uff09",
        "bad_magic": "\u4e0d\u662f ELF \u6a94\u6848\uff08magic \u4e0d\u7b26\uff09\uff1a{path}",
        "unknown_field": "\u672a\u77e5\u7684 e_ident \u6b04\u4f4d\u540d\u7a31\uff1a{name}",
        "ok": "\u5df2\u5f9e {path} \u8b80\u53d6 e_ident \u6b04\u4f4d {field}\u3002",
        "report_title": "ELF \u8b58\u5225\u6b04\u4f4d\u5831\u544a",
        "label_file": "\u6a94\u6848",
        "label_field": "\u6b04\u4f4d",
        "label_index": "\u7d22\u5f15",
        "label_raw": "\u539f\u59cb\u4f4d\u5143\u7d44",
        "label_value": "\u89e3\u8b80\u503c",
        "label_error": "\u932f\u8aa4",
    },
}


def normalize_language(tag: Optional[str]) -> str:
    """Normalize a locale tag to one of the available message languages."""
    if not tag:
        return DEFAULT_LANGUAGE
    value = tag.strip().lower()
    if not value:
        return DEFAULT_LANGUAGE
    if value.startswith("zh"):
        if any(marker in value for marker in ("cn", "hans", "sg", "my")):
            return "zh-Hans"
        return "zh-Hant"
    return value.split(".")[0].split("_")[0]


def detect_language(requested: Optional[str]) -> str:
    if requested:
        return normalize_language(requested)
    for key in ("ELF_IDENT_LANG", "LC_ALL", "LC_MESSAGES", "LANG"):
        value = os.environ.get(key)
        if value:
            return normalize_language(value)
    return DEFAULT_LANGUAGE


def message(language: str, key: str, **kwargs: Any) -> str:
    lang = normalize_language(language)
    table = MESSAGES.get(lang) or MESSAGES[DEFAULT_LANGUAGE]
    template = table.get(key) or MESSAGES[DEFAULT_LANGUAGE].get(key, key)
    return template.format(**kwargs)


# ---------------------------------------------------------------------------
# e_ident field table
# ---------------------------------------------------------------------------

FIELD_INDEX: Dict[str, int] = {
    "EI_MAG0": 0,
    "EI_MAG1": 1,
    "EI_MAG2": 2,
    "EI_MAG3": 3,
    "EI_CLASS": 4,
    "EI_DATA": 5,
    "EI_VERSION": 6,
    "EI_OSABI": 7,
    "EI_ABIVERSION": 8,
    "EI_PAD": 9,
}

ALIASES: Dict[str, str] = {
    "EI_MAG0": "EI_MAG0",
    "EI_MAG1": "EI_MAG1",
    "EI_MAG2": "EI_MAG2",
    "EI_MAG3": "EI_MAG3",
    "EI_CLASS": "EI_CLASS",
    "CLASS": "EI_CLASS",
    "ELFCLASS": "EI_CLASS",
    "EI_DATA": "EI_DATA",
    "DATA": "EI_DATA",
    "ELFDATA": "EI_DATA",
    "EI_VERSION": "EI_VERSION",
    "VERSION": "EI_VERSION",
    "ELFVERSION": "EI_VERSION",
    "EI_OSABI": "EI_OSABI",
    "OSABI": "EI_OSABI",
    "ELFOSABI": "EI_OSABI",
    "EI_ABIVERSION": "EI_ABIVERSION",
    "ABIVERSION": "EI_ABIVERSION",
    "ABI_VERSION": "EI_ABIVERSION",
    "EI_PAD": "EI_PAD",
    "PAD": "EI_PAD",
}

EI_CLASS_LABELS = {0: "ELFCLASSNONE", 1: "ELFCLASS32", 2: "ELFCLASS64"}
EI_DATA_LABELS = {0: "ELFDATANONE", 1: "ELFDATA2LSB", 2: "ELFDATA2MSB"}
EI_VERSION_LABELS = {0: "EV_NONE", 1: "EV_CURRENT"}
EI_MAG_LABELS = {0: "0x7f", 1: "0x45", 2: "0x4c", 3: "0x46"}
EI_OSABI_LABELS = {
    0: "ELFOSABI_NONE",
    1: "ELFOSABI_HPUX",
    2: "ELFOSABI_NETBSD",
    3: "ELFOSABI_LINUX",
    4: "ELFOSABI_HURD",
    6: "ELFOSABI_SOLARIS",
    7: "ELFOSABI_AIX",
    8: "ELFOSABI_IRIX",
    9: "ELFOSABI_FREEBSD",
    10: "ELFOSABI_TRU64",
    11: "ELFOSABI_MODESTO",
    12: "ELFOSABI_OPENBSD",
    13: "ELFOSABI_OPENVMS",
    14: "ELFOSABI_NSK",
    15: "ELFOSABI_AROS",
    16: "ELFOSABI_FENIXOS",
    17: "ELFOSABI_CLOUDABI",
    18: "ELFOSABI_OPENVOS",
    64: "ELFOSABI_ARM_AEABI",
    97: "ELFOSABI_ARM",
    255: "ELFOSABI_STANDALONE",
}


class ElfIdentError(Exception):
    """Raised for every expected, user-facing input/validation failure."""

    def __init__(self, key: str, **kwargs: Any) -> None:
        super().__init__(key)
        self.key = key
        self.kwargs = kwargs


def canonical_field(field_name: str) -> Optional[str]:
    """Case-insensitive alias -> canonical e_ident field name."""
    if field_name is None:
        return None
    return ALIASES.get(field_name.strip().upper())


def decode_field(field: str, raw: int) -> Optional[str]:
    """ABI label for a raw byte, or None when the spec has no named decode."""
    if field == "EI_CLASS":
        return EI_CLASS_LABELS.get(raw)
    if field == "EI_DATA":
        return EI_DATA_LABELS.get(raw)
    if field == "EI_VERSION":
        return EI_VERSION_LABELS.get(raw)
    if field == "EI_OSABI":
        return EI_OSABI_LABELS.get(raw)
    if field.startswith("EI_MAG"):
        return EI_MAG_LABELS.get(int(field[-1]))
    # EI_ABIVERSION and EI_PAD carry no named decode in the ELF spec.
    return None


def analyze(elf_path: str, field_name: str) -> Dict[str, Any]:
    """Read the e_ident block, validate it, and return the result payload."""
    canonical = canonical_field(field_name)
    if canonical is None:
        raise ElfIdentError("unknown_field", name=field_name)
    index = FIELD_INDEX[canonical]

    if not os.path.exists(elf_path):
        raise ElfIdentError("file_missing", path=elf_path)
    if not os.path.isfile(elf_path) or not os.access(elf_path, os.R_OK):
        raise ElfIdentError("file_unreadable", path=elf_path)

    with open(elf_path, "rb") as handle:
        head = handle.read(E_IDENT_SIZE)

    if len(head) < 4 or head[:4] != ELF_MAGIC:
        raise ElfIdentError("bad_magic", path=elf_path)
    if len(head) < E_IDENT_SIZE:
        raise ElfIdentError("file_too_short", path=elf_path, size=len(head))

    raw = head[index]
    return {
        "ok": True,
        "field": canonical,
        "index": index,
        "raw": raw,
        "value": decode_field(canonical, raw),
    }


def render_report(elf_path: str, result: Dict[str, Any], language: str) -> str:
    if result.get("ok"):
        value = result.get("value")
        value_text = "-" if value is None else value
        rows = [
            ("label_file", "`%s`" % elf_path),
            ("label_field", "`%s`" % result["field"]),
            ("label_index", str(result["index"])),
            ("label_raw", "%d (0x%02x)" % (result["raw"], result["raw"])),
            ("label_value", value_text),
        ]
    else:
        rows = [
            ("label_file", "`%s`" % elf_path),
            ("label_error", str(result.get("error", ""))),
        ]
    lines = ["# %s" % message(language, "report_title"), ""]
    for key, value in rows:
        lines.append("- **%s**: %s" % (message(language, key), value))
    return "\n".join(lines) + "\n"


def write_text(path: str, text: str) -> None:
    parent = os.path.dirname(os.path.abspath(path))
    if parent:
        os.makedirs(parent, exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(text)


from pathlib import Path


CANONICAL_REJECT_ERRORS = {
    "bad_magic": "not an ELF file (bad magic)",
    "file_missing": "ELF file not found",
    "file_unreadable": "ELF file is not readable",
    "file_too_short": "file shorter than the 16-byte e_ident block",
    "unknown_field": "unknown e_ident field name",
}


def canonical_reject_text(error: str) -> str:
    """Canonical reject.json text (same shape as btai_core house_workflow_reject_json)."""
    doc = {"error": error, "ok": False}
    return json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def resolve_query(input_raw: str) -> tuple[str, str]:
    """2026-12-04: runner convention `<script> <input> --output <out>`.

    input may be a case directory (reads input.json: {"elf_path": ..., "field_name": ...};
    elf_path is relative to that directory) or a .json query file itself.
    Legacy bare-ELF input falls back to field EI_CLASS.
    """
    path = Path(input_raw)
    if path.is_dir():
        query_path = path / "input.json"
        if not query_path.is_file():
            query_path = path / "file_list.json"
        if not query_path.is_file():
            raise ElfIdentError("bad_magic", path=input_raw)
    elif path.is_file() and path.suffix.lower() == ".json":
        query_path = path
    else:
        return input_raw, "EI_CLASS"
    query = json.loads(query_path.read_text(encoding="utf-8"))
    elf_rel = str(query.get("elf_path") or "").strip()
    if not elf_rel:
        raise ElfIdentError("bad_magic", path=str(query_path))
    field = str(query.get("field_name") or "EI_CLASS").strip()
    elf_path = (query_path.parent / elf_rel) if not os.path.isabs(elf_rel) else Path(elf_rel)
    return str(elf_path), field


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Read one e_ident identification field from a single ELF file."
    )
    parser.add_argument("input_path", nargs="?", default=None,
                        help="case directory / input.json query file (runner convention), or legacy ELF path")
    parser.add_argument("field_name", nargs="?", default=None,
                        help="e_ident field name (legacy second positional, e.g. EI_CLASS)")
    parser.add_argument("--out", "--output", dest="out_path", default=None,
                        help="path for the JSON result")
    parser.add_argument("--report", default=None, help="path for the markdown report")
    parser.add_argument("--lang", default=None, help="language hint for report and messages")
    args = parser.parse_args(argv)

    language = detect_language(args.lang)
    output_path = args.out_path or "result.json"

    try:
        if args.field_name is not None:
            elf_path = args.input_path
            field = args.field_name
        else:
            if not args.input_path:
                parser.error("need <input> (case directory / .json query file) or legacy <elf_path> <field_name>")
            elf_path, field = resolve_query(args.input_path)
        result = analyze(elf_path, field)
        exit_code = 0
    except ElfIdentError as exc:
        canonical_error = CANONICAL_REJECT_ERRORS.get(exc.key, message(language, exc.key, **exc.kwargs))
        out = Path(output_path)
        write_text(str(out.with_name("reject.json")), canonical_reject_text(canonical_error))
        sys.stderr.write(canonical_error + "\n")
        return 2

    write_text(output_path, json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    if args.report:
        write_text(args.report, render_report(elf_path, result, language))
    sys.stdout.write(message(language, "ok", field=result["field"], path=elf_path) + "\n")
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
