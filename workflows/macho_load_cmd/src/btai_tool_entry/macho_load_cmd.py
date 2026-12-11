#!/usr/bin/env python3
"""Extract cmdsize for one named Mach-O load command (house building gate)."""
from __future__ import annotations

import argparse
import base64
import json
import os
import shutil
import struct
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "macho_load_cmd"
SCHEMA = "macho_load_cmd/1"
EVAL_FORMAT = "btai-house-building-eval/1"
BAD_MAGIC_ERROR = "Invalid Mach-O magic: expected MH_MAGIC_64 (0xFEEDFACF)"

LC_NAMES = {
    0x1: "LC_SEGMENT",
    0x2: "LC_SYMTAB",
    0x3: "LC_SYMSEG",
    0x4: "LC_THREAD",
    0x5: "LC_UNIXTHREAD",
    0x6: "LC_LOADFVMLIB",
    0x7: "LC_IDFVMLIB",
    0x8: "LC_IDENT",
    0x9: "LC_FVMFILE",
    0xA: "LC_PREPAGE",
    0xB: "LC_DYSYMTAB",
    0xC: "LC_LOAD_DYLIB",
    0xD: "LC_ID_DYLIB",
    0xE: "LC_LOAD_DYLINKER",
    0xF: "LC_ID_DYLINKER",
    0x10: "LC_PREBOUND_DYLIB",
    0x11: "LC_ROUTINES",
    0x12: "LC_SUB_FRAMEWORK",
    0x13: "LC_SUB_UMBRELLA",
    0x14: "LC_SUB_CLIENT",
    0x15: "LC_SUB_LIBRARY",
    0x16: "LC_TWOLEVEL_HINTS",
    0x17: "LC_PREBIND_CKSUM",
    0x18: "LC_LOAD_WEAK_DYLIB",
    0x19: "LC_SEGMENT_64",
    0x1A: "LC_ROUTINES_64",
    0x1B: "LC_UUID",
    0x1C: "LC_RPATH",
    0x1D: "LC_CODE_SIGNATURE",
    0x1E: "LC_SEGMENT_SPLIT_INFO",
    0x1F: "LC_REEXPORT_DYLIB",
    0x20: "LC_LAZY_LOAD_DYLIB",
    0x21: "LC_ENCRYPTION_INFO",
    0x22: "LC_DYLD_INFO",
    0x23: "LC_DYLD_INFO_ONLY",
    0x24: "LC_LOAD_UPWARD_DYLIB",
    0x25: "LC_VERSION_MIN_MACOSX",
    0x26: "LC_VERSION_MIN_IPHONEOS",
    0x27: "LC_FUNCTION_STARTS",
    0x28: "LC_DYLD_ENVIRONMENT",
    0x29: "LC_MAIN",
    0x2A: "LC_DATA_IN_CODE",
    0x2B: "LC_SOURCE_VERSION",
    0x2C: "LC_DYLIB_CODE_SIGN_DRS",
    0x2D: "LC_ENCRYPTION_INFO_64",
    0x2E: "LC_LINKER_OPTION",
    0x2F: "LC_LINKER_OPTIMIZATION_HINT",
    0x30: "LC_VERSION_MIN_TVOS",
    0x31: "LC_VERSION_MIN_WATCHOS",
    0x32: "LC_NOTE",
    0x33: "LC_BUILD_VERSION",
    0x34: "LC_DYLD_EXPORTS_TRIE",
    0x35: "LC_DYLD_CHAINED_FIXUPS",
    0x36: "LC_FILESET_ENTRY",
}

NAME_TO_CMD = {v: k for k, v in LC_NAMES.items()}


def write_json(path: Path, obj: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def write_reject(output_dir: Path, msg: str) -> int:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, msg)
    except ImportError:
        write_json(reject_path, {"ok": False, "error": msg})
    return 2


def load_input(case_dir: Path, manifest_path: Path) -> tuple[dict[str, Any], bytes, str]:
    if not manifest_path.is_file():
        raise ValueError("input.json not found")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if manifest.get("schema") != SCHEMA:
        raise ValueError("unsupported schema")
    lc = manifest.get("load_command")
    if not isinstance(lc, str) or not lc.strip():
        raise ValueError("load_command is required")
    if manifest.get("macho_b64"):
        try:
            data = base64.b64decode(manifest["macho_b64"], validate=True)
        except Exception as exc:
            raise ValueError(f"bad base64: {exc}") from exc
    elif manifest.get("macho_file"):
        macho_path = case_dir / manifest["macho_file"]
        if not macho_path.is_file():
            raise ValueError(f"macho_file not found: {manifest['macho_file']}")
        data = macho_path.read_bytes()
    else:
        macho_path = case_dir / "macho.bin"
        if not macho_path.is_file():
            raise ValueError("missing macho_b64 or macho_file")
        data = macho_path.read_bytes()
    return manifest, data, lc


def parse_header(data: bytes) -> dict[str, Any]:
    if len(data) < 4:
        raise ValueError("empty or truncated input")
    magic = struct.unpack_from("<I", data, 0)[0]
    if magic == 0xFEEDFACF:
        is64 = True
        endian = "<"
        header_size = 32
    elif magic == 0xFEEDFACE:
        is64 = False
        endian = "<"
        header_size = 28
    elif magic in (0xCFFAEDFE, 0xCEFAEDFE):
        raise ValueError("big-endian Mach-O not supported")
    else:
        raise ValueError(BAD_MAGIC_ERROR)
    if len(data) < header_size:
        raise ValueError("truncated Mach-O header")
    fields = struct.unpack_from(endian + "IiiIIII", data, 0)
    ncmds = fields[4]
    return {
        "is64": is64,
        "endian": endian,
        "ncmds": ncmds,
        "header_size": header_size,
    }


def walk_and_match(data: bytes, header: dict[str, Any], target: str) -> dict[str, Any]:
    t = target.strip()
    target_name: str | None = None
    target_cmd: int | None = None
    if t.upper().startswith("LC_"):
        target_name = t.upper()
        if target_name not in NAME_TO_CMD:
            raise ValueError(f"unknown load command name: {target}")
    else:
        try:
            target_cmd = int(t, 16) if t.lower().startswith("0x") else int(t, 10)
        except ValueError as exc:
            raise ValueError(f"load_command must be LC_* name or numeric cmd: {target}") from exc
    offset = header["header_size"]
    end = len(data)
    for idx in range(header["ncmds"]):
        if offset + 8 > end:
            raise ValueError("load command past EOF")
        cmd, cmdsize = struct.unpack_from(header["endian"] + "II", data, offset)
        if cmdsize == 0:
            raise ValueError("zero cmdsize")
        if offset + cmdsize > end:
            raise ValueError("load command past EOF")
        name = LC_NAMES.get(cmd)
        if target_name is not None:
            matched = name == target_name
        else:
            matched = cmd == target_cmd
        if matched:
            return {
                "cmd": cmd,
                "cmdsize": cmdsize,
                "command_index": idx,
                "name": name or target_name or f"0x{cmd:x}",
            }
        offset += cmdsize
    raise ValueError(f"load command not found: {target}")


def run(input_path: Path, output_dir: Path) -> int:
    output_dir.mkdir(parents=True, exist_ok=True)
    case_dir = input_path.parent
    if input_path.is_file():
        shutil.copy2(input_path, output_dir / input_path.name)
    try:
        _manifest, data, target = load_input(case_dir, input_path)
        header = parse_header(data)
        match = walk_and_match(data, header, target)
        result = {
            "ok": True,
            "load_command": match.get("name") or target,
            "cmd": match["cmd"],
            "cmdsize": match["cmdsize"],
            "command_index": match["command_index"],
            "schema": SCHEMA,
        }
        write_json(output_dir / "result.json", result)
        return 0
    except Exception as exc:
        return write_reject(output_dir, str(exc))


def _ensure_btai_core_importable(repo_root: Path) -> None:
    candidates = [
        repo_root / "packages" / "btai-core" / "src",
        Path("/src/AI-BTAI/packages/btai-core/src"),
    ]
    for core_src in candidates:
        if core_src.is_dir() and str(core_src) not in sys.path:
            sys.path.insert(0, str(core_src))
            return


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(12):
        if (cur / "samples" / WORKFLOW_ID / "sample").is_dir():
            return cur
        if (cur / "packages" / "btai-core" / "src").is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    return Path("/data").resolve()


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    try:
        from btai_core.btai_tool.house_workflow_runtime_paths import resolve_building_artifacts_dir

        eval_path = resolve_building_artifacts_dir(WORKFLOW_ID, repo_root=repo_root) / "eval.json"
    except ImportError:
        eval_path = repo_root / "building_artifacts" / WORKFLOW_ID / "eval.json"
    eval_path.parent.mkdir(parents=True, exist_ok=True)
    doc = {
        "format": EVAL_FORMAT,
        "workflow_id": WORKFLOW_ID,
        "acceptable": True,
        "reasons": "",
        "differences": "",
        "fix_notes": "",
        "machine_readable": True,
        "blocked_for_downstream": "",
        "evaluated_at": report.get("finished_at") or _utc_now_iso(),
        "meta": {"source": "macho_load_cmd.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    os.environ.setdefault("BTAI_DATA_ROOT", str(repo_root))
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "output_kind": "json",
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
        for diff in diffs:
            print(diff, file=sys.stderr)
        print(summary, file=sys.stderr)
        return 1

    report = load_building_report(WORKFLOW_ID, repo_root=repo_root) or {}
    _write_eval_acceptable(repo_root, report=report)
    print(summary)
    if cmd:
        print(" ".join(cmd))
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Report cmdsize for the first matching Mach-O load command.",
    )
    parser.add_argument("--input", type=Path, help="Path to input.json manifest for the case.")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for result.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate.",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build).")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        _ensure_btai_core_importable(repo_root)
        return run_sample_build(repo_root)
    if args.input is None or args.output_dir is None:
        build_parser().error("--input and --output-dir are required unless --sample-build")
    return run(args.input.resolve(), args.output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())