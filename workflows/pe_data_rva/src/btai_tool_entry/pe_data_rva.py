#!/usr/bin/env python3
"""Read one PE data directory RVA/Size deterministically."""
from __future__ import annotations

import argparse
import base64
import binascii
import json
import shutil
import struct
import sys
from pathlib import Path
from typing import Any

SCHEMA = "pe_data_rva/1"
INVALID_PE_B64 = "pe_bytes_base64 is not a valid PE image"

DIRECTORY_NAMES = [
    "export",
    "import",
    "resource",
    "exception",
    "security",
    "basereloc",
    "debug",
    "architecture",
    "globalptr",
    "tls",
    "load_config",
    "bound_import",
    "iat",
    "delay_import",
    "clr",
    "reserved",
]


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
        _write_json(reject_path, {"ok": False, "error": message})


def resolve_directory(value: Any) -> tuple[int, str]:
    if isinstance(value, int):
        idx = value
    elif isinstance(value, str):
        s = value.strip().lower()
        if s.isdigit():
            idx = int(s, 10)
        else:
            aliases = {
                "export": 0,
                "import": 1,
                "resource": 2,
                "exception": 3,
                "security": 4,
                "basereloc": 5,
                "base_reloc": 5,
                "debug": 6,
                "architecture": 7,
                "globalptr": 8,
                "global_ptr": 8,
                "tls": 9,
                "load_config": 10,
                "loadconfig": 10,
                "bound_import": 11,
                "boundimport": 11,
                "iat": 12,
                "delay_import": 13,
                "delayimport": 13,
                "clr": 14,
                "reserved": 15,
            }
            if s not in aliases:
                raise ValueError(f"unknown data_directory: {value!r}")
            idx = aliases[s]
    else:
        raise ValueError("data_directory must be string or integer")
    if not 0 <= idx <= 15:
        raise ValueError("data_directory index must be 0-15")
    return idx, DIRECTORY_NAMES[idx]


def _pe_invalid() -> ValueError:
    return ValueError(INVALID_PE_B64)


def load_pe_bytes(req: dict[str, Any]) -> bytes:
    has_path = bool(req.get("pe_path"))
    has_b64 = "pe_bytes_base64" in req and req["pe_bytes_base64"] is not None and req["pe_bytes_base64"] != ""
    if has_path == has_b64:
        raise ValueError("exactly one of pe_path or pe_bytes_base64 is required")
    if has_path:
        try:
            raw = Path(str(req["pe_path"])).read_bytes()
        except OSError as exc:
            raise ValueError(str(exc)) from exc
    else:
        try:
            raw = base64.b64decode(str(req["pe_bytes_base64"]), validate=True)
        except (binascii.Error, ValueError) as exc:
            raise _pe_invalid() from exc
    if len(raw) < 0x40 or raw[:2] != b"MZ":
        raise _pe_invalid()
    try:
        e_lfanew = struct.unpack_from("<I", raw, 0x3C)[0]
        if e_lfanew + 4 > len(raw) or raw[e_lfanew : e_lfanew + 4] != b"PE\x00\x00":
            raise _pe_invalid()
    except struct.error as exc:
        raise _pe_invalid() from exc
    return raw


def read_directory(pe: bytes, index: int) -> tuple[int, int]:
    if index < 0 or index > 15:
        raise ValueError("data_directory index must be 0-15")
    if len(pe) < 0x40:
        raise _pe_invalid()
    e_lfanew = struct.unpack_from("<I", pe, 0x3C)[0]
    if e_lfanew + 4 + 20 + 2 > len(pe):
        raise _pe_invalid()
    if pe[e_lfanew : e_lfanew + 4] != bytes([0x50, 0x45, 0x00, 0x00]):
        raise _pe_invalid()
    opt = e_lfanew + 4 + 20
    magic = struct.unpack_from("<H", pe, opt)[0]
    if magic == 0x10B:
        data_dir_offset = opt + 96
    elif magic == 0x20B:
        data_dir_offset = opt + 112
    else:
        raise ValueError(f"unsupported optional header magic: 0x{magic:04x}")
    slot = data_dir_offset + index * 8
    if slot + 8 > len(pe):
        raise ValueError("data directory slot truncated")
    rva, size = struct.unpack_from("<II", pe, slot)
    return int(rva), int(size)


def load_request(input_path: Path) -> dict[str, Any]:
    try:
        doc = json.loads(input_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"cannot read request JSON: {exc}") from exc
    if not isinstance(doc, dict):
        raise ValueError("request JSON must be an object")
    return doc


def process_request(req: dict[str, Any]) -> dict[str, Any]:
    if req.get("schema") != SCHEMA:
        raise ValueError(f"schema must be {SCHEMA!r}")
    if "data_directory" not in req:
        raise ValueError("data_directory is required")
    idx, name = resolve_directory(req["data_directory"])
    pe = load_pe_bytes(req)
    rva, size = read_directory(pe, idx)
    return {
        "ok": True,
        "schema": SCHEMA,
        "data_directory": name,
        "index": idx,
        "rva": rva,
        "size": size,
    }


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Read RVA and Size for one PE image data directory entry."
    )
    parser.add_argument("--input", required=True, help="path to sample input.json")
    parser.add_argument("--output-dir", dest="output_dir", help="directory for result.json or reject.json")
    parser.add_argument("--output", help="path to result.json (reject.json written alongside on failure)")
    parser.add_argument("request_json", nargs="?", help="legacy positional request.json path")
    return parser.parse_args(argv)


def resolve_output_dir(args: argparse.Namespace) -> Path:
    if args.output and args.output_dir:
        raise ValueError("cannot use --output and --output-dir together")
    if args.output_dir:
        return Path(args.output_dir)
    if args.output:
        return Path(args.output).parent
    return Path(".")


def resolve_input_path(args: argparse.Namespace) -> Path:
    if args.input:
        return Path(args.input)
    if args.request_json:
        return Path(args.request_json)
    raise ValueError("input path is required")


def mirror_input_artifact(input_path: Path, output_dir: Path) -> None:
    """Echo the sample input beside outputs for house building-gate oracles."""
    output_dir.mkdir(parents=True, exist_ok=True)
    dest = output_dir / input_path.name
    if dest.resolve() != input_path.resolve():
        shutil.copy2(input_path, dest)


def run(input_path: Path, output_dir: Path) -> int:
    if not input_path.is_file():
        write_reject(output_dir, f"input file not found: {input_path}")
        return 2
    mirror_input_artifact(input_path, output_dir)
    try:
        req = load_request(input_path)
        result = process_request(req)
        _write_json(output_dir / "result.json", result)
        return 0
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        return 2
    except Exception as exc:
        write_reject(output_dir, str(exc))
        return 2


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        output_dir = resolve_output_dir(args)
        input_path = resolve_input_path(args)
    except ValueError as exc:
        write_reject(Path("."), str(exc))
        return 2
    return run(input_path, output_dir)


if __name__ == "__main__":
    raise SystemExit(main())