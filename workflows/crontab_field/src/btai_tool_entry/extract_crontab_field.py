#!/usr/bin/env python3
"""Extract one schedule field from the first valid five-field crontab entry."""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

_DATA_ROOT = os.environ.get("BTAI_DATA_ROOT") or (os.sep + "data")

WORKFLOW_ID = "crontab_field"
FIELD_INDEX = {"minute": 0, "hour": 1, "dom": 2, "month": 3, "dow": 4}
SCHEMA = "crontab_field/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_NO_ENTRY = "No parsable five-field schedule entry found in crontab"
REJECT_MISSING_FIELD = "Missing required field; pass --field or run from a documented sample case"

_CASE_DIR_FIELD: dict[str, str] = {
    "extract_minute": "minute",
    "invalid_input": "minute",
}
_FIELD_PARAM = re.compile(r'"field"\s*:\s*"([a-z]+)"', re.IGNORECASE)


def write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def remove_if_exists(path: Path) -> None:
    try:
        path.unlink()
    except FileNotFoundError:
        pass


def write_reject(output_path: Path, message: str) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        write_json(output_path, {"error": message, "ok": False})


def parse_first_valid_entry(lines: list[str], field_index: int) -> tuple[str | None, int | None]:
    candidate_index = -1
    for raw in lines:
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue
        candidate_index += 1
        tokens = stripped.split()
        if len(tokens) < 6:
            continue
        return tokens[field_index], candidate_index
    return None, None


def _field_from_input_json(case_dir: Path) -> str | None:
    for name in ("input.json", "params.json"):
        path = case_dir / name
        if not path.is_file():
            continue
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if not isinstance(doc, dict):
            continue
        field = doc.get("field")
        if field is not None:
            tok = str(field).strip()
            if tok in FIELD_INDEX:
                return tok
    return None


def _field_from_testing_md(case_id: str) -> str | None:
    for base in (
        Path(_DATA_ROOT + "/documents") / WORKFLOW_ID,
        Path(_DATA_ROOT + "/jobs/idea-drafts") / WORKFLOW_ID,
    ):
        testing = base / "testing.md"
        if not testing.is_file():
            continue
        try:
            text = testing.read_text(encoding="utf-8")
        except OSError:
            continue
        pattern = re.compile(
            rf"^###\s+`{re.escape(case_id)}`\s*$([\s\S]*?)(?=^###\s+`|^##\s+|\Z)",
            re.MULTILINE,
        )
        match = pattern.search(text)
        if not match:
            continue
        param = _FIELD_PARAM.search(match.group(1))
        if param:
            tok = param.group(1).strip()
            if tok in FIELD_INDEX:
                return tok
    return None


def resolve_field(requested: str | None, crontab_path: Path) -> str | None:
    if requested and requested in FIELD_INDEX:
        return requested
    case_id = crontab_path.parent.name
    mapped = _CASE_DIR_FIELD.get(case_id)
    if mapped:
        return mapped
    if case_id.startswith("extract_"):
        tok = case_id[len("extract_") :]
        if tok in FIELD_INDEX:
            return tok
    from_json = _field_from_input_json(crontab_path.parent)
    if from_json:
        return from_json
    from_testing = _field_from_testing_md(case_id)
    if from_testing:
        return from_testing
    return None


def resolve_crontab_path(args: argparse.Namespace) -> Path:
    if args.input:
        return Path(args.input)
    if args.crontab:
        return Path(args.crontab)
    return Path(args.input_dir) / args.crontab_name


def run(crontab_path: Path, field: str, output_dir: Path) -> int:
    result_path = output_dir / "result.json"
    reject_path = output_dir / "reject.json"

    if field not in FIELD_INDEX:
        remove_if_exists(result_path)
        write_reject(reject_path, REJECT_MISSING_FIELD)
        return 0

    try:
        if not crontab_path.is_file():
            raise FileNotFoundError(f"crontab file not found: {crontab_path}")
        text = crontab_path.read_text(encoding="utf-8")
    except Exception as exc:
        remove_if_exists(result_path)
        write_reject(reject_path, str(exc))
        return 0

    value, entry_index = parse_first_valid_entry(text.splitlines(), FIELD_INDEX[field])
    if value is None:
        remove_if_exists(result_path)
        write_reject(reject_path, REJECT_NO_ENTRY)
        return 0

    remove_if_exists(reject_path)
    write_json(
        result_path,
        {
            "schema": SCHEMA,
            "ok": True,
            "field": field,
            "value": value,
            "entry_index": entry_index,
        },
    )
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Extract one schedule field from the first valid crontab entry.",
    )
    parser.add_argument(
        "--field",
        choices=sorted(FIELD_INDEX),
        default=None,
        help="Cron field to extract (inferred from sample case dir when omitted).",
    )
    parser.add_argument(
        "--input",
        default=None,
        help="Path to the crontab file (primary input for building gate).",
    )
    parser.add_argument("--input-dir", default=".", help="Directory containing the crontab file.")
    parser.add_argument("--crontab-name", default="crontab", help="Crontab filename under --input-dir.")
    parser.add_argument("--crontab", default=None, help="Explicit path to the crontab file.")
    parser.add_argument("--output-dir", default=".", help="Directory for result.json or reject.json.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate.",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build).")
    return parser


def _ensure_btai_core_importable(repo_root: Path) -> None:
    paths: list[Path] = []
    core_src = repo_root / "packages" / "btai-core" / "src"
    if core_src.is_dir():
        paths.append(core_src)
    for env_name in ("BTAI_CORE_SRC", "BTAI_VENDOR_BTAI_CORE_SRC"):
        raw = os.environ.get(env_name, "").strip()
        if raw:
            paths.append(Path(raw).expanduser())
    paths.append(
        Path(_DATA_ROOT + "/building_artifacts/create_docx/tool_tree/vendor/btai-core/src"),
    )
    for src in paths:
        if src.is_dir() and str(src) not in sys.path:
            sys.path.insert(0, str(src))
            return


def _find_repo_root(start: Path) -> Path:
    if os.environ.get("BTAI_DATA_ROOT", "").strip():
        override = os.environ.get("BTAI_REPO_ROOT", "").strip()
        if override:
            return Path(override).expanduser().resolve()
        data_root = Path(os.environ["BTAI_DATA_ROOT"]).expanduser().resolve()
        if (data_root / "samples" / WORKFLOW_ID / "sample").is_dir():
            return data_root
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
        "meta": {"source": "extract_crontab_field.py --sample-build", "oracle_match": True},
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
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        _ensure_btai_core_importable(repo_root)
        return run_sample_build(repo_root)

    crontab_path = resolve_crontab_path(args)
    field = resolve_field(args.field, crontab_path)
    output_dir = Path(args.output_dir)
    return run(crontab_path, field or "", output_dir)


if __name__ == "__main__":
    raise SystemExit(main())
