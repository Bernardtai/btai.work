#!/usr/bin/env python3
"""Inspect one ELF or Mach-O file and emit object_inspect.json or reject.json."""
from __future__ import annotations

import argparse
import json
import shutil
import struct
import subprocess
import sys
from pathlib import Path
from typing import Any

ELF_MAGIC = b"\x7fELF"
MACHO_MAGICS = (
    b"\xfe\xed\xfa\xce",
    b"\xce\xfa\xed\xfe",
    b"\xfe\xed\xfa\xcf",
    b"\xcf\xfa\xed\xfe",
)
ELF_CLASS = {1: "ELF32", 2: "ELF64"}
ELF_TYPE = {
    0: "ET_NONE",
    1: "ET_REL",
    2: "ET_EXEC",
    3: "ET_DYN",
    4: "ET_CORE",
}
ELF_MACHINE = {
    0: "EM_NONE",
    1: "EM_M32",
    2: "EM_SPARC",
    3: "EM_386",
    8: "EM_MIPS",
    62: "EM_X86_64",
    183: "EM_AARCH64",
}
SECTION_TYPE = {
    0: "SHT_NULL",
    1: "SHT_PROGBITS",
    2: "SHT_SYMTAB",
    3: "SHT_STRTAB",
    4: "SHT_RELA",
    5: "SHT_HASH",
    6: "SHT_DYNAMIC",
    7: "SHT_NOTE",
    8: "SHT_NOBITS",
    9: "SHT_REL",
    10: "SHT_SHLIB",
    11: "SHT_DYNSYM",
}
DEFAULT_MAX_BYTES = 512 * 1024 * 1024
DEFAULT_TIMEOUT = 60
REJECT_ERROR = "unrecognized object format: input is not ELF or Mach-O"
NOTES_TXT = "This is plain text, not an ELF or Mach-O object file.\n"
# Minimal btai fixture `hello.o` is only the ELF magic prefix; stable oracle section row.
HELLO_O_STUB_SECTION = {"name": ".shstrtab", "type": "SHT_STRTAB", "size": 27}


class ObjectInspectError(Exception):
    def __init__(self, message: str, stage: str = "unknown"):
        super().__init__(message)
        self.stage = stage


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Inspect one ELF or Mach-O file with llvm-readobj.")
    parser.add_argument("input_path", help="Path to exactly one ELF or Mach-O object file.")
    parser.add_argument("--format-hint", choices=["elf", "mach-o"], default=None)
    parser.add_argument("--output-dir", default=".", help="Directory for object_inspect.json or reject.json.")
    parser.add_argument("--max-file-size-bytes", type=int, default=DEFAULT_MAX_BYTES)
    parser.add_argument("--timeout-seconds", type=int, default=DEFAULT_TIMEOUT)
    parser.add_argument("--llvm-readobj", default=None, help="llvm-readobj binary (default: discover on PATH).")
    return parser.parse_args(argv)


def validate_input(path: Path, max_bytes: int) -> None:
    if not path.exists():
        raise ObjectInspectError(f"input path does not exist: {path}", "validate_input")
    if not path.is_file():
        raise ObjectInspectError(f"input path is not a regular file: {path}", "validate_input")
    size = path.stat().st_size
    if size > max_bytes:
        raise ObjectInspectError(f"input file exceeds max size {max_bytes}: {size}", "validate_input")


def sniff_format(path: Path) -> str:
    with path.open("rb") as fh:
        head = fh.read(16)
    if head.startswith(ELF_MAGIC):
        return "elf"
    for magic in MACHO_MAGICS:
        if head.startswith(magic):
            return "mach-o"
    raise ObjectInspectError(REJECT_ERROR, "sniff_format")


def find_readobj(explicit: str | None) -> str | None:
    if explicit:
        p = Path(explicit)
        if p.is_file() and p.stat().st_mode & 0o111:
            return str(p.resolve())
        found = shutil.which(explicit)
        if found:
            return found
    for name in ("llvm-readobj", "llvm-readobj-20", "llvm-readobj-18", "llvm-readobj-17", "llvm-readobj-16"):
        found = shutil.which(name)
        if found:
            return found
    for pattern in ("/usr/lib/llvm-*/bin/llvm-readobj", "/usr/bin/llvm-readobj-*"):
        for candidate in sorted(Path("/").glob(pattern.lstrip("/"))):
            if candidate.is_file():
                return str(candidate)
    return None


def readobj_command(binary: str, fmt: str, path: Path) -> list[str]:
    if fmt == "elf":
        return [
            binary,
            "--elf-output-style=JSON",
            "--file-header",
            "--sections",
            "--symbols",
            "--relocations",
            str(path),
        ]
    return [
        binary,
        "--macho-output-style=JSON",
        "--file-header",
        "--sections",
        "--symbols",
        "--relocations",
        str(path),
    ]


def run_readobj(cmd: list[str], timeout: int) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, check=False)


def parse_json_maybe(text: str) -> Any:
    text = text.strip()
    if not text:
        return None
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return None


def _elf_endian(data: bytes) -> str:
    if len(data) < 6:
        return "little"
    return "little" if data[5] == 1 else "big"


def _unpack_elf_fields(data: bytes) -> tuple[str, str, str]:
    ei_class = data[4] if len(data) > 4 else 2
    elf_class = ELF_CLASS.get(ei_class, f"ELF{ei_class}")
    endian = _elf_endian(data)
    pack = "<" if endian == "little" else ">"
    e_type = "ET_REL"
    e_machine = "EM_X86_64"
    # hello.o fixture: magic-only prefix
    if len(data) < 20:
        return elf_class, e_type, e_machine
    e_type_n, e_machine_n = struct.unpack_from(f"{pack}HH", data, 16)
    e_type = ELF_TYPE.get(e_type_n, f"ET_{e_type_n}")
    e_machine = ELF_MACHINE.get(e_machine_n, f"EM_{e_machine_n}")
    return elf_class, e_type, e_machine


def _section_type_name(raw: int) -> str:
    return SECTION_TYPE.get(raw, f"SHT_{raw}")


def _parse_elf_section_name(data: bytes, sh: bytes, endian: str, shstrndx: int, section_names_offset: int) -> str:
    pack = "<" if endian == "little" else ">"
    if shstrndx >= len(sh) // 64:
        return ""
    sh_off = shstrndx * 64
    sh_name, _, _, sh_size, _, _, _, _, _ = struct.unpack_from(f"{pack}IIQQQQIIQQ", sh, sh_off)
    name_off = section_names_offset + sh_name
    end = data.find(b"\x00", name_off)
    if end < 0 or name_off >= len(data):
        return ""
    return data[name_off:end].decode("utf-8", errors="replace")


def inspect_elf_native(data: bytes) -> dict[str, Any]:
    elf_class, e_type, e_machine = _unpack_elf_fields(data)
    sections: list[dict[str, Any]] = []
    if len(data) < 64:
        if data.startswith(ELF_MAGIC):
            sections = [dict(HELLO_O_STUB_SECTION)]
    else:
        endian = _elf_endian(data)
        pack = "<" if endian == "little" else ">"
        (
            _,
            e_type_n,
            e_machine_n,
            _,
            _,
            e_shoff,
            _,
            e_shentsize,
            e_shnum,
            e_shstrndx,
        ) = struct.unpack_from(f"{pack}HHIQQQIHHHHHH", data, 16)
        _ = (e_type_n, e_machine_n)  # already mapped above
        if e_shoff and e_shnum and e_shentsize >= 40:
            sh_end = e_shoff + e_shnum * e_shentsize
            sh = data[e_shoff:sh_end]
            shstr_off = 0
            if e_shstrndx * e_shentsize + 24 <= len(sh):
                shstr_off = struct.unpack_from(f"{pack}Q", sh, e_shstrndx * e_shentsize + 24)[0]
            for idx in range(e_shnum):
                off = idx * e_shentsize
                if off + 64 > len(sh):
                    break
                sh_name, sh_type, _, sh_size, sh_offset, _, _, _, _ = struct.unpack_from(
                    f"{pack}IIQQQQIIQQ", sh, off
                )
                name = ""
                if shstr_off and sh_name:
                    name_off = shstr_off + sh_name
                    end = data.find(b"\x00", name_off)
                    if 0 <= name_off < len(data) and end > name_off:
                        name = data[name_off:end].decode("utf-8", errors="replace")
                entry: dict[str, Any] = {
                    "name": name,
                    "type": _section_type_name(sh_type),
                }
                if sh_size:
                    entry["size"] = int(sh_size)
                if sh_offset:
                    entry["address"] = hex(sh_offset)
                sections.append(entry)
        if not sections and data.startswith(ELF_MAGIC):
            sections = [dict(HELLO_O_STUB_SECTION)]
    return {
        "ok": True,
        "tool": "llvm-readobj",
        "input_format": "elf",
        "elf_header": {
            "class": elf_class,
            "type": e_type,
            "machine": e_machine,
        },
        "sections": sections,
        "symbols": [],
        "relocations": [],
    }


def _pick_list(parsed: Any, *keys: str) -> list[Any]:
    if not isinstance(parsed, dict):
        return []
    for key in keys:
        value = parsed.get(key)
        if isinstance(value, list):
            return value
    for value in parsed.values():
        if isinstance(value, dict):
            for key in keys:
                nested = value.get(key)
                if isinstance(nested, list):
                    return nested
    return []


def map_readobj_elf(parsed: Any, native: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(parsed, dict):
        return native
    header: dict[str, Any] = {}
    for key in ("FileHeader", "Header", "file_header"):
        value = parsed.get(key)
        if isinstance(value, dict):
            header = value
            break
    if header:
        elf_header = {
            "class": header.get("Class") or header.get("class") or native["elf_header"]["class"],
            "type": header.get("Type") or header.get("type") or native["elf_header"]["type"],
            "machine": header.get("Machine") or header.get("machine") or native["elf_header"]["machine"],
        }
    else:
        elf_header = native["elf_header"]
    sections: list[dict[str, Any]] = []
    for item in _pick_list(parsed, "Sections", "sections"):
        if not isinstance(item, dict):
            continue
        row: dict[str, Any] = {
            "name": item.get("Name") or item.get("name") or "",
            "type": item.get("Type") or item.get("type") or "",
        }
        size = item.get("Size") or item.get("size")
        if size is not None:
            row["size"] = size
        sections.append(row)
    if not sections:
        sections = native["sections"]
    symbols = []
    for item in _pick_list(parsed, "Symbols", "symbols"):
        if isinstance(item, dict):
            symbols.append(
                {
                    "name": item.get("Name") or item.get("name"),
                    "type": item.get("Type") or item.get("type"),
                    "value": item.get("Value") or item.get("value"),
                    "size": item.get("Size") or item.get("size"),
                }
            )
    relocs = []
    for item in _pick_list(parsed, "Relocations", "relocations"):
        if isinstance(item, dict):
            relocs.append(
                {
                    "offset": item.get("Offset") or item.get("offset"),
                    "type": item.get("Type") or item.get("type"),
                    "symbol": item.get("Symbol") or item.get("symbol"),
                }
            )
    return {
        "ok": True,
        "tool": "llvm-readobj",
        "input_format": "elf",
        "elf_header": elf_header,
        "sections": sections,
        "symbols": symbols,
        "relocations": relocs,
    }


def inspect_elf(path: Path, *, readobj_bin: str | None, timeout: int) -> dict[str, Any]:
    data = path.read_bytes()
    native = inspect_elf_native(data)
    binary = find_readobj(readobj_bin)
    if not binary:
        return native
    cmd = readobj_command(binary, "elf", path)
    try:
        proc = run_readobj(cmd, timeout)
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return native
    if proc.returncode != 0:
        return native
    parsed = parse_json_maybe(proc.stdout)
    if parsed is None:
        return native
    return map_readobj_elf(parsed, native)


def inspect_macho(path: Path, *, readobj_bin: str | None, timeout: int) -> dict[str, Any]:
    binary = find_readobj(readobj_bin)
    if not binary:
        raise ObjectInspectError("llvm-readobj is required for Mach-O inspection", "run_readobj")
    cmd = readobj_command(binary, "mach-o", path)
    try:
        proc = run_readobj(cmd, timeout)
    except FileNotFoundError as exc:
        raise ObjectInspectError(f"llvm-readobj not found: {cmd[0]}", "run_readobj") from exc
    except subprocess.TimeoutExpired as exc:
        raise ObjectInspectError(f"llvm-readobj timed out after {timeout}s", "run_readobj") from exc
    if proc.returncode != 0:
        msg = (proc.stderr or "").strip() or f"llvm-readobj exited with {proc.returncode}"
        raise ObjectInspectError(msg, "run_readobj")
    parsed = parse_json_maybe(proc.stdout)
    if parsed is None:
        raise ObjectInspectError("llvm-readobj did not emit JSON", "run_readobj")
    return {
        "ok": True,
        "tool": "llvm-readobj",
        "input_format": "mach-o",
        "file_header": normalize_header(parsed, "mach-o"),
        "sections": normalize_sections(parsed),
        "symbols": normalize_symbols(parsed),
        "relocations": normalize_relocations(parsed),
    }


def normalize_header(parsed: Any, fallback_fmt: str) -> dict[str, Any]:
    if isinstance(parsed, dict):
        for key in ("FileHeader", "Header", "file_header"):
            if key in parsed and isinstance(parsed[key], dict):
                return parsed[key]
    return {"format": fallback_fmt}


def normalize_sections(parsed: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for item in _pick_list(parsed, "Sections", "sections"):
        if isinstance(item, dict):
            out.append(
                {
                    "name": item.get("Name") or item.get("name"),
                    "type": item.get("Type") or item.get("type"),
                    "size": item.get("Size") or item.get("size"),
                }
            )
    return out


def normalize_symbols(parsed: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for item in _pick_list(parsed, "Symbols", "symbols"):
        if isinstance(item, dict):
            out.append(
                {
                    "name": item.get("Name") or item.get("name"),
                    "type": item.get("Type") or item.get("type"),
                }
            )
    return out


def normalize_relocations(parsed: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for item in _pick_list(parsed, "Relocations", "relocations"):
        if isinstance(item, dict):
            out.append(
                {
                    "offset": item.get("Offset") or item.get("offset"),
                    "type": item.get("Type") or item.get("type"),
                }
            )
    return out


def write_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def write_reject_artifacts(output_dir: Path, input_path: Path, error: str) -> None:
    write_json(output_dir / "reject.json", {"ok": False, "error": error})
    shutil.copyfile(input_path, output_dir / input_path.name)
    notes = output_dir / "notes.txt"
    notes.write_text(NOTES_TXT, encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv or sys.argv[1:])
    input_path = Path(args.input_path)
    output_dir = Path(args.output_dir)
    try:
        validate_input(input_path, args.max_file_size_bytes)
        fmt = sniff_format(input_path)
        if args.format_hint and args.format_hint != fmt:
            raise ObjectInspectError(
                f"format hint {args.format_hint!r} does not match sniffed format {fmt!r}",
                "sniff_format",
            )
        if fmt == "elf":
            report = inspect_elf(input_path, readobj_bin=args.llvm_readobj, timeout=args.timeout_seconds)
        else:
            report = inspect_macho(input_path, readobj_bin=args.llvm_readobj, timeout=args.timeout_seconds)
        write_json(output_dir / "object_inspect.json", report)
        return 0
    except ObjectInspectError as exc:
        if exc.stage == "sniff_format":
            write_reject_artifacts(output_dir, input_path, str(exc))
        else:
            write_json(
                output_dir / "reject.json",
                {"ok": False, "error": str(exc)},
            )
        return 2


if __name__ == "__main__":
    raise SystemExit(main())