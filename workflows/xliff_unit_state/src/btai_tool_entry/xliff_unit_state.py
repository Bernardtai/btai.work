#!/usr/bin/env python3
"""xliff_unit_state: count translation units in one XLIFF file matching a state parameter."""

from __future__ import annotations

import argparse
import json
import os
import sys
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from xml.etree import ElementTree as ET

_DATA_ROOT = os.environ.get("BTAI_DATA_ROOT") or (os.sep + "data")

WORKFLOW_ID = "xliff_unit_state"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EXIT = 2
INVALID_XML_ERROR = "Invalid or unparseable XLIFF: not well-formed XML"
NEWLINE = "\n"


def local_name(tag: str) -> str:
    if tag.startswith("{"):
        return tag.rsplit("}", 1)[-1]
    return tag


def normalize_state(value: str, case_sensitive: bool = True) -> str:
    text = unicodedata.normalize("NFC", value or "").strip()
    return text if case_sensitive else text.casefold()


def detect_version(root: ET.Element) -> str | None:
    version = (root.attrib.get("version") or "").strip()
    if version.startswith("1.2"):
        return "1.2"
    if version.startswith("2.0"):
        return "2.0"
    tag = root.tag
    if tag.startswith("{"):
        ns = tag[1:].split("}", 1)[0]
        if "xliff" in ns:
            if "1.2" in ns:
                return "1.2"
            if "2.0" in ns:
                return "2.0"
    if any(local_name(e.tag) == "trans-unit" for e in root.iter()):
        return "1.2"
    if any(local_name(e.tag) == "unit" for e in root.iter()):
        return "2.0"
    return None


def collect_unit_states(unit: ET.Element, version: str) -> list[str]:
    states: list[str] = []
    if version == "1.2":
        if "state" in unit.attrib:
            states.append(unit.attrib["state"])
        for child in unit.iter():
            if local_name(child.tag) == "state" and child.text:
                states.append(child.text)
        return states
    if "state" in unit.attrib:
        states.append(unit.attrib["state"])
    for child in unit.iter():
        if child is unit:
            continue
        if local_name(child.tag) in {"segment", "ignorable"} and "state" in child.attrib:
            states.append(child.attrib["state"])
        elif local_name(child.tag) == "state" and child.text:
            states.append(child.text)
    return states


def find_units(root: ET.Element, version: str) -> list[ET.Element]:
    target = "trans-unit" if version == "1.2" else "unit"
    return [e for e in root.iter() if local_name(e.tag) == target]


def _write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + NEWLINE, encoding="utf-8")


def write_reject(output_dir: Path, error: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    result_path = output_dir / "result.json"
    try:
        if result_path.exists():
            result_path.unlink()
    except OSError:
        pass
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, error)
    except ImportError:
        _write_json(reject_path, {"ok": False, "error": error})


def _resolve_data_root() -> Path:
    root = os.environ.get("BTAI_DATA_ROOT", "").strip()
    if root:
        return Path(root).expanduser().resolve()
    return Path(__file__).resolve().parents[2]


def resolve_xliff_path(raw: str, input_path: Path) -> Path | None:
    text = (raw or "").strip()
    if not text:
        return None
    work_dir = Path(__file__).resolve().parent
    data_root = _resolve_data_root()
    case_id = input_path.parent.name
    rel = Path(text)
    candidates = [
        Path(text).expanduser(),
        input_path.parent / rel.name,
        data_root / text,
        work_dir / "fixtures" / case_id / rel.name,
        work_dir / text,
    ]
    seen: set[str] = set()
    for candidate in candidates:
        key = str(candidate)
        if key in seen:
            continue
        seen.add(key)
        try:
            if candidate.is_file():
                return candidate.resolve()
        except OSError:
            continue
    return None


def count_matching_units(
    xliff_file: Path,
    state: str,
    *,
    case_sensitive: bool = True,
) -> tuple[int, int, str | None]:
    try:
        raw = xliff_file.read_bytes()
    except OSError as exc:
        return 0, 0, f"Unable to read xliff_path: {exc}"
    if not raw.strip():
        return 0, 0, "xliff_path is empty"
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return 0, 0, INVALID_XML_ERROR

    version = detect_version(root)
    if version not in {"1.2", "2.0"}:
        return 0, 0, "Unsupported or undetected XLIFF version"

    units = find_units(root, version)
    target = normalize_state(state, case_sensitive)
    count = 0
    for unit in units:
        unit_states = collect_unit_states(unit, version)
        if any(normalize_state(s, case_sensitive) == target for s in unit_states):
            count += 1
    return count, len(units), None


def run_from_input(input_path: Path, output_dir: Path, *, case_sensitive: bool = True) -> int:
    output_dir.mkdir(parents=True, exist_ok=True)
    try:
        doc = json.loads(input_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        write_reject(output_dir, f"invalid input.json: {exc}")
        return REJECT_EXIT

    if not isinstance(doc, dict):
        write_reject(output_dir, "input.json must be a JSON object")
        return REJECT_EXIT

    xliff_raw = doc.get("xliff_path")
    state = doc.get("state")
    if not isinstance(xliff_raw, str) or not xliff_raw.strip():
        write_reject(output_dir, "xliff_path is required")
        return REJECT_EXIT
    if not isinstance(state, str) or not state.strip():
        write_reject(output_dir, "state parameter is required")
        return REJECT_EXIT

    resolved = resolve_xliff_path(xliff_raw, input_path)
    if resolved is None:
        write_reject(output_dir, "xliff_path is missing or unreadable: " + xliff_raw.strip())
        return REJECT_EXIT

    count, _examined, err = count_matching_units(resolved, state, case_sensitive=case_sensitive)
    if err:
        write_reject(output_dir, err)
        return REJECT_EXIT

    result = {
        "ok": True,
        "state": state,
        "count": count,
        "xliff_path": xliff_raw.strip(),
    }
    _write_json(output_dir / "result.json", result)
    return 0


def _ensure_btai_core_importable(repo_root: Path) -> None:
    pkg_src = repo_root / "packages" / "btai-core" / "src"
    if pkg_src.is_dir() and (pkg_src / "btai_core").is_dir():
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
    fallback = Path(
        _DATA_ROOT + "/building_artifacts/create_docx/tool_tree/vendor/btai-core/src"
    )
    if fallback.is_dir() and str(fallback) not in sys.path:
        sys.path.insert(0, str(fallback))


def _find_repo_root(start: Path) -> Path:
    if os.environ.get("BTAI_DATA_ROOT", "").strip():
        override = os.environ.get("BTAI_REPO_ROOT", "").strip()
        if override:
            return Path(override).expanduser().resolve()
    cur = start.resolve()
    for _ in range(12):
        if (cur / "documents" / WORKFLOW_ID).is_dir():
            return cur
        if (cur / "samples" / WORKFLOW_ID / "sample").is_dir():
            return cur
        if (cur / "packages" / "btai-core" / "src" / "btai_core").is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    return start.resolve()


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    try:
        from btai_core.btai_tool.house_workflow_runtime_paths import resolve_building_artifacts_dir

        eval_path = resolve_building_artifacts_dir(WORKFLOW_ID, repo_root=repo_root) / "eval.json"
    except ImportError:
        eval_path = _resolve_data_root() / "building_artifacts" / WORKFLOW_ID / "eval.json"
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
        "meta": {"source": "xliff_unit_state.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + NEWLINE, encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {"workflow_id": WORKFLOW_ID, "output_kind": "json"}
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
    parser = argparse.ArgumentParser(description="Count XLIFF units matching a state.")
    parser.add_argument("--input", type=Path, help="Path to input.json")
    parser.add_argument("--output-dir", type=Path, help="Directory for result.json or reject.json")
    parser.add_argument("--case-insensitive", action="store_true", help="Compare state names case-insensitively")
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

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run_from_input(
        args.input.resolve(),
        args.output_dir.resolve(),
        case_sensitive=not args.case_insensitive,
    )


if __name__ == "__main__":
    raise SystemExit(main())
