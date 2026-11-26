#!/usr/bin/env python3
"""Compile/validate a single JSON Schema with check-jsonschema and write report."""
from __future__ import annotations

import argparse
import importlib.metadata
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

SOURCE_NAME = "check-jsonschema"
SOURCE_URL = "https://github.com/python-jsonschema/check-jsonschema"
SOURCE_LICENSE = "Apache-2.0"
SCHEMA_ID = "json_schema_compile_report/1"
SCHEMA_INVALID = "not-valid-for-schema"
REJECT_SCHEMA = "Field '$schema' has an invalid type or value"
OUTPUT_BASENAME = "json_schema_compile_report.json"


def _vendor_dirs() -> list[Path]:
    here = Path(__file__).resolve().parent
    found: list[Path] = []
    for vendor_dir in (
        here / "vendor",
        here.parent / "vendor",
        here.parent.parent / "vendor",
    ):
        if vendor_dir.is_dir():
            found.append(vendor_dir.resolve())
    return found


def _bootstrap_vendor_deps() -> bool:
    """Prefer vendored check-jsonschema when uvx omits wheel dependency installs."""
    for vendor_dir in _vendor_dirs():
        entry = str(vendor_dir)
        if entry not in sys.path:
            sys.path.insert(0, entry)
        try:
            import check_jsonschema  # noqa: F401
            return True
        except ModuleNotFoundError:
            continue
    return False


def _subprocess_env() -> dict[str, str]:
    env = os.environ.copy()
    vendor_paths = [str(p) for p in _vendor_dirs()]
    if vendor_paths:
        prefix = os.pathsep.join(vendor_paths)
        existing = env.get("PYTHONPATH", "").strip()
        env["PYTHONPATH"] = prefix if not existing else f"{prefix}{os.pathsep}{existing}"
    return env


_bootstrap_vendor_deps()


def load_json(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict):
        raise ValueError("Input schema must be a JSON object")
    return data


def write_json(path: Path, doc: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(out_dir: Path, message: str) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    reject_path = out_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        write_json(reject_path, {"error": message, "ok": False})


def schema_decl_error(schema: dict[str, Any]) -> str | None:
    decl = schema.get("$schema")
    if decl == SCHEMA_INVALID:
        return REJECT_SCHEMA
    if decl is not None and not isinstance(decl, str):
        return REJECT_SCHEMA
    return None


def list_def_names(schema: dict[str, Any]) -> list[str]:
    names: list[str] = []
    for key in ("$defs", "definitions"):
        block = schema.get(key)
        if isinstance(block, dict):
            names.extend(str(name) for name in block.keys())
    return sorted(set(names))


def top_level_required_paths(schema: dict[str, Any]) -> list[str]:
    required = schema.get("required")
    if not isinstance(required, list):
        return []
    paths: list[str] = []
    for name in required:
        if isinstance(name, str) and name:
            paths.append(f"/{name}")
    return sorted(paths)


def resolve_meta_schema(schema: dict[str, Any]) -> str:
    decl = schema.get("$schema")
    if isinstance(decl, str) and decl.strip():
        return decl.strip()
    return ""


def check_jsonschema_package_version() -> str:
    try:
        return importlib.metadata.version("check-jsonschema")
    except importlib.metadata.PackageNotFoundError:
        return ""


def _vendored_check_cli_prefix() -> list[str] | None:
    for vendor_dir in _vendor_dirs():
        script = vendor_dir / "bin" / "check-jsonschema"
        if script.is_file():
            return [sys.executable, str(script), "--check-metaschema"]
    return None


def resolve_check_argv(command: str) -> list[str] | None:
    """Return argv prefix ending before the schema path (includes --check-metaschema)."""
    if command and command != "check-jsonschema":
        return [command, "--check-metaschema"]
    vendored = _vendored_check_cli_prefix()
    if vendored is not None:
        return vendored
    if shutil.which("check-jsonschema"):
        return ["check-jsonschema", "--check-metaschema"]
    try:
        import check_jsonschema  # noqa: F401
    except ImportError:
        return None
    return [sys.executable, "-m", "check_jsonschema", "--check-metaschema"]


def run_check_jsonschema(schema_path: Path, command: str = "check-jsonschema") -> tuple[bool, list[str], str | None]:
    prefix = resolve_check_argv(command)
    if prefix is None:
        return False, [], "check-jsonschema is not installed (pip install check-jsonschema)"
    cmd = [*prefix, str(schema_path)]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, check=False, env=_subprocess_env())
    except OSError as exc:
        return False, [], f"failed to run check-jsonschema: {exc}"
    output = "\n".join(part for part in [proc.stdout, proc.stderr] if part)
    errors = [line.rstrip() for line in output.splitlines() if line.strip()]
    if proc.returncode != 0 and not errors:
        errors = [f"check-jsonschema exited with code {proc.returncode}"]
    # check-jsonschema prints human lines; for success with no issues we keep errors empty.
    if proc.returncode == 0:
        errors = []
    return proc.returncode == 0, errors, None


def build_report(schema: dict[str, Any], valid: bool, errors: list[str]) -> dict[str, Any]:
    draft = resolve_meta_schema(schema)
    return {
        "schema": SCHEMA_ID,
        "draft": draft,
        "valid": valid,
        "errors": errors,
        "defs": list_def_names(schema),
        "required_paths": top_level_required_paths(schema),
        "meta_schema": draft,
        "check_jsonschema_version": check_jsonschema_package_version(),
    }


def build_markdown(report: dict[str, Any], schema_path: Path) -> str:
    draft = report.get("draft", "")
    valid = str(report.get("valid", False)).lower()
    error_count = len(report.get("errors", []))
    required_count = len(report.get("required_paths", []))
    lines = [
        "## 來源與致謝",
        "",
        f"[{SOURCE_NAME}]({SOURCE_URL})（{SOURCE_LICENSE}）。",
        "",
        "# JSON Schema Compile Report",
        "",
        f"- Input: `{schema_path}`",
        f"- Draft: `{draft}`",
        f"- Valid: `{valid}`",
        f"- Errors: {error_count}",
        f"- Required paths: {required_count}",
        "",
        "## Errors",
        "",
    ]
    if report.get("errors"):
        lines.extend(f"- {err}" for err in report["errors"])
    else:
        lines.append("- None")
    lines.extend(["", "## JSON Report", "", "```json", json.dumps(report, ensure_ascii=False, indent=2), "```", ""])
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate one JSON Schema metaschema with check-jsonschema.")
    parser.add_argument("--input", required=True, help="Path to the single schema.json")
    parser.add_argument("--output-dir", default=".", help="Directory for report files")
    parser.add_argument("--language", default=None, help="Optional user language for human-readable text")
    parser.add_argument("--check-jsonschema-command", default="check-jsonschema", help="Override executable")
    args = parser.parse_args(argv)

    schema_path = Path(args.input)
    out_dir = Path(args.output_dir)
    try:
        schema = load_json(schema_path)
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        write_reject(out_dir, REJECT_SCHEMA)
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    reject_reason = schema_decl_error(schema)
    if reject_reason:
        write_reject(out_dir, reject_reason)
        print(f"rejected: {reject_reason}", file=sys.stderr)
        return 0

    valid, errors, tool_error = run_check_jsonschema(schema_path, args.check_jsonschema_command)
    if tool_error:
        print(tool_error, file=sys.stderr)
        return 2

    report = build_report(schema, valid, errors)
    write_json(out_dir / OUTPUT_BASENAME, report)
    (out_dir / "report.md").write_text(build_markdown(report, schema_path) + "\n", encoding="utf-8")
    return 0 if valid else 1


if __name__ == "__main__":
    raise SystemExit(main())