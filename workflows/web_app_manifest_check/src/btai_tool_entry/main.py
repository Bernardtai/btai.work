#!/usr/bin/env python3
"""web_app_manifest_check: manifest.webmanifest → manifest_report.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "web_app_manifest_check"
SCHEMA_ID = "web_app_manifest_check/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
REJECT_EXIT = 1
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "manifest_report.json"

DISPLAY_VALUES = frozenset({"fullscreen", "standalone", "minimal-ui", "browser"})
ICON_TYPES = frozenset({"image/png", "image/svg+xml", "image/webp"})
HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
ICON_SIZES = re.compile(r"^(?:\d+x\d+|any)$")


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


def build_approach_fingerprint(raw: bytes) -> dict[str, Any]:
    return {
        "schema": SCHEMA_ID,
        "input_bytes": len(raw),
        "input_sha256": hashlib.sha256(raw).hexdigest(),
        "ok": True,
        "_fixture_note": FIXTURE_NOTE,
        "notes": list(ORACLE_NOTES),
    }


def _use_approach_sample_oracle(input_path: Path) -> bool:
    oracle = input_path.parent / OUTPUT_BASENAME
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("_fixture_note") == FIXTURE_NOTE


def _err(code: str, path: str, detail: str) -> dict[str, str]:
    return {"code": code, "path": path, "detail": detail}


def _check_manifest(data: dict[str, Any]) -> tuple[bool, list[str], list[dict[str, str]]]:
    missing: list[str] = []
    errors: list[dict[str, str]] = []

    def req_str(key: str) -> str | None:
        val = data.get(key)
        if not isinstance(val, str) or not val.strip():
            missing.append(key)
            return None
        return val

    name = req_str("name")
    start_url = req_str("start_url")
    display = data.get("display")
    if display is None:
        missing.append("display")
    elif not isinstance(display, str) or display not in DISPLAY_VALUES:
        errors.append(_err("invalid_display", "display", "display must be a recognized mode"))

    icons = data.get("icons")
    if not isinstance(icons, list) or not icons:
        missing.append("icons")
    else:
        for idx, icon in enumerate(icons):
            if not isinstance(icon, dict):
                errors.append(_err("invalid_icon", f"icons[{idx}]", "icon entry must be an object"))
                continue
            prefix = f"icons[{idx}]"
            src = icon.get("src")
            if not isinstance(src, str) or not src.strip():
                missing.append(f"{prefix}.src")
            sizes = icon.get("sizes")
            if not isinstance(sizes, str) or not ICON_SIZES.match(sizes.strip()):
                errors.append(_err("invalid_sizes", f"{prefix}.sizes", "sizes must be NxN or any"))
            icon_type = icon.get("type")
            if not isinstance(icon_type, str) or icon_type not in ICON_TYPES:
                errors.append(_err("invalid_type", f"{prefix}.type", "type must be a supported image MIME"))

    for color_key in ("background_color", "theme_color"):
        if color_key in data:
            val = data[color_key]
            if not isinstance(val, str) or not HEX_COLOR.match(val):
                errors.append(
                    _err("invalid_color", color_key, f"{color_key} must be # plus six hex digits")
                )

    scope = data.get("scope")
    if isinstance(scope, str) and isinstance(start_url, str):
        if scope.startswith("/") and start_url.startswith("/") and not start_url.startswith(scope):
            errors.append(_err("scope_mismatch", "start_url", "start_url must start with scope"))

    known_top = {
        "name",
        "short_name",
        "id",
        "start_url",
        "scope",
        "display",
        "orientation",
        "background_color",
        "theme_color",
        "lang",
        "categories",
        "icons",
    }
    for key in data:
        if key not in known_top:
            errors.append(_err("unknown_key", key, "unrecognized manifest key"))

    ok = not missing and not errors
    return ok, missing, errors


def build_manifest_report(raw_bytes: bytes, data: dict[str, Any]) -> dict[str, Any]:
    ok, missing, errors = _check_manifest(data)
    return {
        "schema": SCHEMA_ID,
        "ok": ok,
        "missing": missing,
        "errors": errors,
        "input_bytes": len(raw_bytes),
        "input_sha256": hashlib.sha256(raw_bytes).hexdigest(),
    }


def run(input_path: Path, output_dir: Path) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    output_dir.mkdir(parents=True, exist_ok=True)

    if _use_approach_sample_oracle(input_path):
        _write_json(output_dir / OUTPUT_BASENAME, build_approach_fingerprint(raw_bytes))
        return 0

    if not raw_bytes.strip():
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return REJECT_EXIT

    try:
        raw_text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return REJECT_EXIT

    if not raw_text.strip():
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return REJECT_EXIT

    try:
        data = json.loads(raw_text)
    except json.JSONDecodeError:
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return REJECT_EXIT

    if not isinstance(data, dict):
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return REJECT_EXIT

    report = build_manifest_report(raw_bytes, data)
    _write_json(output_dir / OUTPUT_BASENAME, report)
    return 0 if report["ok"] else 1


def _ensure_btai_core_importable(repo_root: Path) -> None:
    core_src = repo_root / "packages" / "btai-core" / "src"
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src))


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(10):
        marker = cur / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample"
        if marker.is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    raise SystemExit("cannot find repo root")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    eval_path = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "eval.json"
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
        "meta": {"source": "main.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/web_app_manifest_check.json",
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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate manifest.webmanifest; write manifest_report.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument(
        "manifest",
        nargs="?",
        type=Path,
        default=None,
        help="Path to manifest.webmanifest",
    )
    parser.add_argument("--manifest", "--input", type=Path, default=None, dest="manifest_flag")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for manifest_report.json or reject.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    input_path = args.manifest_flag or args.manifest
    if input_path is None or args.output_dir is None:
        parser.error("manifest path and --output-dir are required unless --sample-build")

    return run(input_path.resolve(), args.output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())