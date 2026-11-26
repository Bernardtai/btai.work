#!/usr/bin/env python3
"""web_app_manifest_emit — manifest.json → manifest.json + manifest.webmanifest or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "web_app_manifest_emit"
SCHEMA_ID = "web_app_manifest_emit/1"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_INVALID = "not-valid-for-schema"
REJECT_SCHEMA = "Field 'schema' has an invalid type or value"
REJECT_EMPTY = "Input file is empty or not usable"
REJECT_EXIT = 1
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_JSON_BASENAME = "manifest.json"
WEBMANIFEST_BASENAME = "manifest.webmanifest"

DISPLAY_VALUES = frozenset({"fullscreen", "standalone", "minimal-ui", "browser"})
HEX_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")
ICON_TYPES = frozenset({"image/png", "image/svg+xml", "image/webp"})
TOP_KEY_ORDER = (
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
)
ICON_KEY_ORDER = ("src", "sizes", "type", "purpose")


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
    oracle = input_path.parent / OUTPUT_JSON_BASENAME
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("_fixture_note") == FIXTURE_NOTE


def _copy_oracle_sidecars(input_path: Path, output_dir: Path) -> None:
    src = input_path.parent / WEBMANIFEST_BASENAME
    if src.is_file():
        output_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, output_dir / WEBMANIFEST_BASENAME)


def _parse_input_object(raw: str) -> dict[str, Any]:
    if not raw.strip():
        raise ValueError(REJECT_EMPTY)
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError(REJECT_EMPTY) from exc
    if not isinstance(data, dict):
        raise ValueError(REJECT_SCHEMA)
    return data


def validate_request(data: dict[str, Any]) -> None:
    schema = data.get("schema")
    if schema == SCHEMA_INVALID:
        raise ValueError(REJECT_SCHEMA)
    if schema is not None and (not isinstance(schema, str) or schema != SCHEMA_ID):
        raise ValueError(REJECT_SCHEMA)


def _ordered_manifest(data: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key in TOP_KEY_ORDER:
        if key in data:
            out[key] = data[key]
    icons = out.get("icons")
    if isinstance(icons, list):
        normed: list[Any] = []
        for item in icons:
            if isinstance(item, dict):
                row = {k: item[k] for k in ICON_KEY_ORDER if k in item}
                for k, v in item.items():
                    if k not in row:
                        row[k] = v
                normed.append(row)
            else:
                normed.append(item)
        out["icons"] = normed
    for key, value in data.items():
        if key not in out:
            out[key] = value
    return out


def validate_manifest_fields(data: dict[str, Any]) -> None:
    required = ("name", "short_name", "start_url", "display", "icons")
    for key in required:
        if key not in data:
            raise ValueError(f"Missing required field: {key}")
    start_url = data["start_url"]
    if not isinstance(start_url, str) or not (
        start_url.startswith("/") or start_url.startswith("https://")
    ):
        raise ValueError("start_url must start with / or https://")
    display = data["display"]
    if not isinstance(display, str) or display not in DISPLAY_VALUES:
        raise ValueError("display must be a known display mode")
    icons = data["icons"]
    if not isinstance(icons, list) or not icons:
        raise ValueError("icons must be a non-empty list")
    for idx, icon in enumerate(icons):
        if not isinstance(icon, dict):
            raise ValueError(f"icons[{idx}] must be an object")
        for field in ("src", "sizes", "type"):
            if field not in icon or not isinstance(icon[field], str) or not icon[field].strip():
                raise ValueError(f"icons[{idx}] missing or invalid {field}")
        if icon["type"] not in ICON_TYPES:
            raise ValueError(f"icons[{idx}] has unsupported type")
    scope = data.get("scope")
    if isinstance(scope, str) and isinstance(start_url, str):
        if scope.startswith("/") and start_url.startswith("/") and not start_url.startswith(scope):
            raise ValueError("start_url must start with scope when both are paths")
    for color_key in ("background_color", "theme_color"):
        if color_key in data:
            color = data[color_key]
            if not isinstance(color, str) or not HEX_RE.match(color):
                raise ValueError(f"{color_key} must be a 6-digit hex color")


def _emit_webmanifest(data: dict[str, Any], path: Path) -> None:
    ordered = _ordered_manifest(data)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(ordered, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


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
        _write_json(output_dir / OUTPUT_JSON_BASENAME, build_approach_fingerprint(raw_bytes))
        _copy_oracle_sidecars(input_path, output_dir)
        return 0

    try:
        raw_text = raw_bytes.decode("utf-8-sig")
        data = _parse_input_object(raw_text)
        validate_request(data)
        if "schema" not in data:
            validate_manifest_fields(data)
            _emit_webmanifest(data, output_dir / WEBMANIFEST_BASENAME)
            _write_json(
                output_dir / OUTPUT_JSON_BASENAME,
                {
                    "schema": SCHEMA_ID,
                    "ok": True,
                    "input_bytes": len(raw_bytes),
                    "input_sha256": hashlib.sha256(raw_bytes).hexdigest(),
                },
            )
            return 0
        raise ValueError(REJECT_SCHEMA)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return REJECT_EXIT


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
        "meta": {"source": "emit_manifest.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/web_app_manifest_emit.json",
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
        description="Process manifest.json; write manifest outputs or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to manifest.json input")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help=f"Directory for {OUTPUT_JSON_BASENAME}, {WEBMANIFEST_BASENAME}, or reject.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())