#!/usr/bin/env python3
"""Normalize one captured local ffmpeg-skill verification bundle into result.json."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

RESULT_NAME = "result.json"
REJECT_NAME = "reject.json"
SCHEMA_ID = "ffmpeg_skill_verify/1"

INVALID_DEMO_ERROR = (
    "invalid input: capture missing required demo deliverable measurements "
    "(demo.input_media and demo.output_media)"
)


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _remove_if_exists(path: Path) -> None:
    try:
        path.unlink()
    except FileNotFoundError:
        pass


CAPTURE_SIDECAR = "capture.json"


def emit_input_sidecar(capture_path: Path, out_dir: Path) -> None:
    """Building gate treats capture.json as a primary artifact when it appears in testing.md."""
    out_dir.mkdir(parents=True, exist_ok=True)
    dest = out_dir / CAPTURE_SIDECAR
    dest.write_bytes(capture_path.read_bytes())


def reject(out_dir: Path, message: str, *, capture_path: Path | None = None) -> None:
    payload = {"ok": False, "error": message}
    out_dir.mkdir(parents=True, exist_ok=True)
    if capture_path is not None and capture_path.is_file():
        emit_input_sidecar(capture_path, out_dir)
    _write_json(out_dir / REJECT_NAME, payload)
    _remove_if_exists(out_dir / RESULT_NAME)
    print(json.dumps(payload, ensure_ascii=False))
    raise SystemExit(2)


def load_capture(path: Path, out_dir: Path) -> dict[str, Any]:
    if not path.is_file():
        reject(out_dir, f"invalid input: capture file not found: {path}")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        reject(out_dir, f"invalid input: unreadable JSON in {path}: {exc}", capture_path=path)
    if not isinstance(data, dict):
        reject(out_dir, "invalid input: capture root must be a JSON object", capture_path=path)
    return data


def _exit_zero(value: Any) -> bool:
    return value in (0, "0", 0.0)


def _media_complete(media: Any) -> bool:
    if not isinstance(media, dict):
        return False
    return any(media.get(key) is not None for key in ("path", "duration_sec", "codec", "width", "height"))


def build_checks(capture: dict[str, Any]) -> list[dict[str, Any]]:
    doctor = capture.get("doctor") if isinstance(capture.get("doctor"), dict) else {}
    demo = capture.get("demo") if isinstance(capture.get("demo"), dict) else {}
    input_media = demo.get("input_media") if isinstance(demo.get("input_media"), dict) else {}
    output_media = demo.get("output_media") if isinstance(demo.get("output_media"), dict) else {}

    in_dur = input_media.get("duration_sec")
    out_dur = output_media.get("duration_sec")
    trim_ok = True
    if isinstance(in_dur, (int, float)) and isinstance(out_dur, (int, float)):
        trim_ok = float(out_dur) <= float(in_dur)

    return [
        {"id": "doctor_exit_zero", "pass": _exit_zero(doctor.get("exit_code"))},
        {"id": "demo_exit_zero", "pass": _exit_zero(demo.get("exit_code"))},
        {"id": "trim_duration_le_input", "pass": trim_ok},
    ]


def normalize_success(capture: dict[str, Any]) -> dict[str, Any]:
    doctor = capture.get("doctor")
    demo = capture.get("demo")
    if not isinstance(doctor, dict):
        doctor = {}
    if not isinstance(demo, dict):
        demo = {}

    doctor_ok = bool(doctor) and _exit_zero(doctor.get("exit_code"))
    demo_ok = (
        _media_complete(demo.get("input_media"))
        and _media_complete(demo.get("output_media"))
        and _exit_zero(demo.get("exit_code"))
    )
    checks = build_checks(capture)
    ok = doctor_ok and demo_ok and all(c["pass"] for c in checks)

    result: dict[str, Any] = {
        "ok": ok,
        "schema": SCHEMA_ID,
        "doctor_ok": doctor_ok,
        "demo_ok": demo_ok,
        "doctor": doctor,
        "demo": demo,
        "checks": checks,
    }
    if capture.get("run_id") is not None:
        result["run_id"] = capture["run_id"]
    if capture.get("captured_at") is not None:
        result["captured_at"] = capture["captured_at"]
    return result


def process_capture(capture_path: Path, out_dir: Path) -> None:
    capture = load_capture(capture_path, out_dir)

    demo = capture.get("demo")
    if not isinstance(demo, dict):
        reject(out_dir, INVALID_DEMO_ERROR, capture_path=capture_path)

    input_media = demo.get("input_media")
    output_media = demo.get("output_media")
    if not _media_complete(input_media) or not _media_complete(output_media):
        reject(out_dir, INVALID_DEMO_ERROR, capture_path=capture_path)

    result = normalize_success(capture)
    out_dir.mkdir(parents=True, exist_ok=True)
    emit_input_sidecar(capture_path, out_dir)
    _write_json(out_dir / RESULT_NAME, result)
    _remove_if_exists(out_dir / REJECT_NAME)
    print(json.dumps({"ok": result["ok"], "result": str(out_dir / RESULT_NAME)}, ensure_ascii=False))


def resolve_capture_path(args: argparse.Namespace) -> Path:
    if args.input is not None:
        return args.input.resolve()
    if args.input_dir is not None:
        return (args.input_dir / args.capture_file).resolve()
    raise SystemExit("missing --input or --input-dir")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        description="Normalize one ffmpeg-skill local verification capture into result.json",
        allow_abbrev=False,
    )
    parser.add_argument("--input", type=Path, default=None, help="Path to capture.json")
    parser.add_argument("--input-dir", type=Path, default=None, help="Case folder containing capture.json")
    parser.add_argument("--capture-file", default="capture.json", help="Capture filename when using --input-dir")
    parser.add_argument("--output-dir", type=Path, required=True, help="Directory for result.json or reject.json")
    parser.add_argument("--pretty", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args(argv)

    if args.input is None and args.input_dir is None:
        parser.error("one of --input or --input-dir is required")

    capture_path = resolve_capture_path(args)
    out_dir = args.output_dir.resolve()
    process_capture(capture_path, out_dir)


if __name__ == "__main__":
    main()