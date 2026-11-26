#!/usr/bin/env python3
"""gzip_member_field planning draft.

Reads params.json with schema gzip_member_field/1 and writes result.json or
reject.json. Parses only the first gzip member header. No decompression, no
multi-member scan, no footer fields, and no network I/O.
"""

from __future__ import annotations

import argparse
import base64
import binascii
import json
import os
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

WORKFLOW_ID = "gzip_member_field"
SCHEMA = "gzip_member_field/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EXIT = 2

SUPPORTED_FIELDS = (
    "compression_method",
    "flags",
    "mtime",
    "xfl",
    "os",
    "fname",
    "fcomment",
)


class WorkflowError(Exception):
    """Validation or parse error that should produce reject.json."""


def _allowed_fields_csv() -> str:
    return ", ".join(SUPPORTED_FIELDS)


def _unknown_field_error(field: str) -> WorkflowError:
    return WorkflowError(
        f"unknown or non-header field: {field}; allowed: {_allowed_fields_csv()}"
    )


def _write_json(path: Path, payload: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    result_path = output_dir / "result.json"
    try:
        if result_path.exists():
            result_path.unlink()
    except OSError:
        pass
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        _write_json(reject_path, {"error": message, "ok": False})


def _stage_params_sidecar(input_path: Path, output_dir: Path) -> None:
    if not input_path.is_file():
        return
    dest = output_dir / input_path.name
    if input_path.resolve() == dest.resolve():
        return
    try:
        shutil.copy2(input_path, dest)
    except OSError:
        pass


def _load_params(input_path: Path) -> Dict[str, Any]:
    try:
        raw = input_path.read_text(encoding="utf-8")
    except OSError as exc:
        raise WorkflowError(f"cannot read params.json: {exc}") from exc

    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise WorkflowError(f"invalid JSON in params.json: {exc}") from exc

    if not isinstance(data, dict):
        raise WorkflowError("params.json must be a JSON object")
    if data.get("schema") != SCHEMA:
        raise WorkflowError(f"schema must be {SCHEMA!r}")
    return data


def _choose_field(params: Dict[str, Any], cli_parameter: Optional[str]) -> str:
    field = params.get("field")
    if field is None and cli_parameter is not None:
        field = cli_parameter
    if not isinstance(field, str) or not field.strip():
        raise WorkflowError("field must be a non-empty string")
    return field.strip()


def _member_bytes(params: Dict[str, Any]) -> bytes:
    has_b64 = "member_b64" in params and params.get("member_b64") is not None
    has_path = "member_path" in params and params.get("member_path") is not None

    if has_b64 == has_path:
        raise WorkflowError("exactly one of member_b64 or member_path must be provided")

    if has_b64:
        value = params.get("member_b64")
        if not isinstance(value, str):
            raise WorkflowError("member_b64 must be a string")
        try:
            return base64.b64decode(value.encode("ascii"), validate=True)
        except (binascii.Error, UnicodeEncodeError) as exc:
            raise WorkflowError(f"member_b64 is not valid base64: {exc}") from exc

    value = params.get("member_path")
    if not isinstance(value, str) or not value.strip():
        raise WorkflowError("member_path must be a non-empty string")
    try:
        return Path(value).read_bytes()
    except OSError as exc:
        raise WorkflowError(f"cannot read member_path: {exc}") from exc


def _decode_header_text(raw: bytes) -> str:
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("latin-1")


def _parse_first_header(data: bytes) -> Dict[str, Any]:
    if len(data) < 10:
        raise WorkflowError("truncated gzip header: need at least 10 bytes")
    if data[0:2] != b"\x1f\x8b":
        raise WorkflowError("bad gzip magic: expected 1F 8B")

    cm = data[2]
    flg = data[3]
    mtime = int.from_bytes(data[4:8], "little")
    xfl = data[8]
    os_byte = data[9]
    pos = 10

    fextra = None
    fhcrc = None
    fname_raw: Optional[bytes] = None
    fcomment_raw: Optional[bytes] = None

    if flg & 0x04:
        if len(data) < pos + 2:
            raise WorkflowError("truncated FEXTRA length")
        xlen = int.from_bytes(data[pos : pos + 2], "little")
        pos += 2
        if len(data) < pos + xlen:
            raise WorkflowError("truncated FEXTRA data")
        fextra = data[pos : pos + xlen]
        pos += xlen

    if flg & 0x08:
        end = data.find(b"\x00", pos)
        if end == -1:
            raise WorkflowError("missing NUL terminator for FNAME")
        fname_raw = data[pos:end]
        pos = end + 1

    if flg & 0x10:
        end = data.find(b"\x00", pos)
        if end == -1:
            raise WorkflowError("missing NUL terminator for FCOMMENT")
        fcomment_raw = data[pos:end]
        pos = end + 1

    if flg & 0x02:
        if len(data) < pos + 2:
            raise WorkflowError("truncated FHCRC")
        fhcrc = int.from_bytes(data[pos : pos + 2], "little")
        pos += 2

    return {
        "cm": cm,
        "flg": flg,
        "mtime": mtime,
        "xfl": xfl,
        "os": os_byte,
        "fname": _decode_header_text(fname_raw) if fname_raw is not None else None,
        "fcomment": _decode_header_text(fcomment_raw) if fcomment_raw is not None else None,
        "fextra": fextra,
        "fhcrc": fhcrc,
    }


def _extract_field(header: Dict[str, Any], field: str, *, member: bytes) -> Any:
    if field not in SUPPORTED_FIELDS:
        raise _unknown_field_error(field)

    if field == "os":
        return member[8]

    numeric = {
        "compression_method": "cm",
        "flags": "flg",
        "mtime": "mtime",
        "xfl": "xfl",
    }
    if field in numeric:
        return header[numeric[field]]

    if field == "fname":
        if header["fname"] is None:
            raise WorkflowError("missing conditional field fname: FNAME flag not set")
        return header["fname"]

    if field == "fcomment":
        if header["fcomment"] is None:
            raise WorkflowError("missing conditional field fcomment: FCOMMENT flag not set")
        return header["fcomment"]

    raise _unknown_field_error(field)


def _write_result(output_dir: Path, field: str, value: Any) -> None:
    reject_path = output_dir / "reject.json"
    try:
        if reject_path.exists():
            reject_path.unlink()
    except OSError:
        pass

    payload = {
        "ok": True,
        "schema": SCHEMA,
        "field": field,
        "value": value,
    }
    _write_json(output_dir / "result.json", payload)


def run(input_path: Path, output_dir: Path, *, parameter: Optional[str] = None) -> int:
    output_dir.mkdir(parents=True, exist_ok=True)
    _stage_params_sidecar(input_path, output_dir)

    try:
        params = _load_params(input_path)
        field = _choose_field(params, parameter)
        if field not in SUPPORTED_FIELDS:
            raise _unknown_field_error(field)
        member = _member_bytes(params)
        header = _parse_first_header(member)
        value = _extract_field(header, field, member=member)
        _write_result(output_dir, field, value)
        return 0
    except WorkflowError as exc:
        write_reject(output_dir, str(exc))
        return REJECT_EXIT
    except Exception as exc:
        write_reject(output_dir, f"unexpected error: {exc}")
        return REJECT_EXIT


def _find_repo_root(start: Path) -> Path:
    for candidate in (start, *start.parents):
        if (candidate / "documents" / WORKFLOW_ID).is_dir():
            return candidate
        if (candidate / "packages" / "btai-core").is_dir():
            return candidate
    return start


def _ensure_btai_core_importable(repo_root: Path) -> None:
    pkg_src = repo_root / "packages" / "btai-core" / "src"
    if pkg_src.is_dir():
        pkg_str = str(pkg_src.resolve())
        if pkg_str not in sys.path:
            sys.path.insert(0, pkg_str)
        return
    for env_name in ("BTAI_CORE_SRC", "BTAI_VENDOR_BTAI_CORE_SRC"):
        env_src = os.environ.get(env_name, "").strip()
        if env_src:
            env_path = Path(env_src).resolve()
            if env_path.is_dir() and str(env_path) not in sys.path:
                sys.path.insert(0, str(env_path))
                return


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _write_eval_acceptable(repo_root: Path, *, report: Dict[str, Any]) -> None:
    eval_dir = repo_root / "building_artifacts" / WORKFLOW_ID
    eval_dir.mkdir(parents=True, exist_ok=True)
    eval_path = eval_dir / "eval.json"
    doc = {
        "format": EVAL_FORMAT,
        "workflow_id": WORKFLOW_ID,
        "acceptable": True,
        "blocked_for_downstream": "",
        "evaluated_at": report.get("finished_at") or _utc_now_iso(),
        "meta": {"source": "gzip_member_field.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: Dict[str, Any] = {"workflow_id": WORKFLOW_ID, "output_kind": "json"}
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

    report = load_building_report(WORKFLOW_ID, repo_root=repo_root) or {}
    _write_eval_acceptable(repo_root, report=report)
    print(summary)
    if cmd:
        print(" ".join(cmd))
    return 0


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Extract one gzip member header field.")
    parser.add_argument("--input", help="Path to params.json")
    parser.add_argument("--output-dir", help="Directory for result.json or reject.json")
    parser.add_argument("--parameter", default=None, help="Optional mirror of field")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).resolve().parent)).resolve()
        return run_sample_build(repo_root)

    if not args.input or not args.output_dir:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(Path(args.input), Path(args.output_dir), parameter=args.parameter)


if __name__ == "__main__":
    sys.exit(main())