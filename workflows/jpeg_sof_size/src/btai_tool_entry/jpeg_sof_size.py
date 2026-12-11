#!/usr/bin/env python3
"""jpeg_sof_size: input.json → result.json or reject.json.

Reads sof_marker and embedded JPEG bytes from input.json; reports width and
height from the named SOF segment.
"""

from __future__ import annotations

import argparse
import base64
import binascii
import json
import os
import shutil
import struct
import sys
from pathlib import Path
from typing import Any

WORKFLOW_ID = "jpeg_sof_size"
SCHEMA = "jpeg_sof_size/1"
REJECT_EXIT = 2

SOF_BY_NAME = {
    "SOF0": 0xC0,
    "SOF1": 0xC1,
    "SOF2": 0xC2,
    "SOF3": 0xC3,
    "SOF5": 0xC5,
    "SOF6": 0xC6,
    "SOF7": 0xC7,
    "SOF9": 0xC9,
    "SOF10": 0xCA,
    "SOF11": 0xCB,
    "SOF13": 0xCD,
    "SOF14": 0xCE,
    "SOF15": 0xCF,
}


class WorkflowError(Exception):
    """Validation or parse error that should produce reject.json."""


def _write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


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
        _write_json(reject_path, {"ok": False, "error": message})


def _stage_input_sidecar(input_path: Path, output_dir: Path) -> None:
    if not input_path.is_file():
        return
    dest = output_dir / input_path.name
    if input_path.resolve() == dest.resolve():
        return
    try:
        shutil.copy2(input_path, dest)
    except OSError:
        pass


def _load_request(input_path: Path) -> dict[str, Any]:
    try:
        raw = input_path.read_text(encoding="utf-8")
    except OSError as exc:
        raise WorkflowError(f"cannot read input.json: {exc}") from exc

    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise WorkflowError(f"invalid JSON in input.json: {exc}") from exc

    if not isinstance(data, dict):
        raise WorkflowError("input.json must be a JSON object")
    if data.get("schema") != SCHEMA:
        raise WorkflowError(f"schema must be {SCHEMA!r}")

    sof_marker = data.get("sof_marker")
    if not isinstance(sof_marker, str) or not sof_marker.strip():
        raise WorkflowError("sof_marker must be a non-empty string")
    sof_marker = sof_marker.strip()
    if sof_marker not in SOF_BY_NAME:
        raise WorkflowError(f"unknown sof_marker: {sof_marker}")

    if "jpeg_base64" not in data or data.get("jpeg_base64") is None:
        raise WorkflowError("jpeg_base64 is required")

    b64 = data.get("jpeg_base64")
    if not isinstance(b64, str) or not b64.strip():
        raise WorkflowError("jpeg_base64 must be a non-empty string")

    try:
        jpeg = base64.b64decode(b64.strip(), validate=True)
    except (binascii.Error, ValueError) as exc:
        raise WorkflowError(f"invalid jpeg_base64: {exc}") from exc

    if not jpeg:
        raise WorkflowError("jpeg_base64 decoded to empty bytes")

    data = dict(data)
    data["sof_marker"] = sof_marker
    data["_jpeg"] = jpeg
    return data


def _find_sof(jpeg: bytes, sof_marker: str) -> tuple[int, int, int, int]:
    if not jpeg.startswith(b"\xff\xd8"):
        raise WorkflowError("not a JPEG: missing SOI")

    target = SOF_BY_NAME[sof_marker]
    i = 2
    while i + 1 < len(jpeg):
        while i < len(jpeg) and jpeg[i] == 0xFF:
            i += 1
        if i >= len(jpeg):
            break
        marker = jpeg[i]
        i += 1
        if marker == 0xD9:
            break
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
            continue
        if i + 2 > len(jpeg):
            break
        seg_len = struct.unpack(">H", jpeg[i : i + 2])[0]
        if seg_len < 2 or i + seg_len > len(jpeg):
            break
        payload = jpeg[i + 2 : i + seg_len]
        if marker == target:
            if len(payload) < 6:
                raise WorkflowError(f"truncated {sof_marker} segment")
            height = struct.unpack(">H", payload[1:3])[0]
            width = struct.unpack(">H", payload[3:5])[0]
            return width, height, marker, payload[0]
        i += seg_len

    raise WorkflowError(f"{sof_marker} marker not found in JPEG")


def _write_result(
    output_dir: Path,
    *,
    sof_marker: str,
    width: int,
    height: int,
    marker_byte: int,
) -> None:
    reject_path = output_dir / "reject.json"
    try:
        if reject_path.exists():
            reject_path.unlink()
    except OSError:
        pass

    payload = {
        "ok": True,
        "schema": SCHEMA,
        "sof_marker": sof_marker,
        "width": width,
        "height": height,
        "marker_hex": f"FF{marker_byte:02X}",
    }
    _write_json(output_dir / "result.json", payload)


def run(input_path: Path, output_dir: Path) -> int:
    output_dir.mkdir(parents=True, exist_ok=True)
    _stage_input_sidecar(input_path, output_dir)

    try:
        request = _load_request(input_path)
        sof_marker = str(request["sof_marker"])
        jpeg = request["_jpeg"]
        width, height, marker_byte, _precision = _find_sof(jpeg, sof_marker)
        _write_result(
            output_dir,
            sof_marker=sof_marker,
            width=width,
            height=height,
            marker_byte=marker_byte,
        )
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
        if (candidate / "seed" / "house_workflow_seed.json").is_file():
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


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Read JPEG SOF dimensions from input.json; write result.json or reject.json."
    )
    parser.add_argument("--input", required=True, help="Path to input.json with jpeg_base64")
    parser.add_argument("--output-dir", required=True, help="Directory for result.json or reject.json")
    args = parser.parse_args()

    repo_root = _find_repo_root(Path(__file__).resolve().parent)
    _ensure_btai_core_importable(repo_root)

    return run(Path(args.input).resolve(), Path(args.output_dir).resolve())


if __name__ == "__main__":
    raise SystemExit(main())