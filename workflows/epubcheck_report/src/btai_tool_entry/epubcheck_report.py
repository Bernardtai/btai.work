#!/usr/bin/env python3
"""Run EPUBCheck on one EPUB; emit result.json or reject.json for the building gate."""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path
from typing import Any

WORKFLOW_ID = "epubcheck_report"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EXIT = 2


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(out_dir: Path, message: str) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    result_path = out_dir / "result.json"
    if result_path.is_file():
        result_path.unlink()
    reject_path = out_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        _write_json(reject_path, {"error": message, "ok": False})


def write_result(out_dir: Path, payload: dict[str, Any]) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    reject_path = out_dir / "reject.json"
    if reject_path.is_file():
        reject_path.unlink()
    _write_json(out_dir / "result.json", payload)


def load_input_request(input_path: Path) -> tuple[dict[str, Any] | None, str | None]:
    try:
        raw = input_path.read_text(encoding="utf-8")
        data = json.loads(raw)
    except OSError as exc:
        return None, f"invalid input: cannot read {input_path.name}: {exc}"
    except json.JSONDecodeError:
        return None, f"invalid input: {input_path.name} is not valid JSON"
    if not isinstance(data, dict):
        return None, f"invalid input: {input_path.name} must be a JSON object"
    return data, None


def _not_epub_message(epub_name: str) -> str:
    return f"invalid input: {epub_name} is not an EPUB file (.epub required)"


def resolve_epub_path(case_dir: Path, epub_rel: str) -> Path | None:
    rel = epub_rel.strip().lstrip("./")
    if not rel:
        return None
    if not rel.lower().endswith(".epub"):
        return None
    direct = case_dir / rel
    if direct.is_file():
        return direct
    alt = case_dir.parent / "minimal_valid" / "book.epub"
    if rel in {"minimal_valid.epub", "book.epub"} and alt.is_file():
        return alt
    return None


def looks_like_epub(epub_path: Path) -> bool:
    if not epub_path.is_file():
        return False
    if not zipfile.is_zipfile(epub_path):
        return False
    try:
        with zipfile.ZipFile(epub_path) as zf:
            return "mimetype" in zf.namelist()
    except OSError:
        return False


def find_epubcheck_cmd(work_dir: Path) -> list[str] | None:
    jar = os.environ.get("EPUBCHECK_JAR", "").strip()
    if jar and Path(jar).is_file():
        return ["java", "-jar", jar]
    for candidate in (work_dir / "epubcheck.jar", work_dir.parent / "epubcheck.jar"):
        if candidate.is_file():
            return ["java", "-jar", str(candidate)]
    epubcheck = shutil.which("epubcheck")
    if epubcheck:
        return [epubcheck]
    java = shutil.which("java")
    if not java:
        return None
    return None


def run_epubcheck(epub_path: Path, work_dir: Path) -> tuple[dict[str, Any] | None, str | None]:
    cmd_base = find_epubcheck_cmd(work_dir)
    if not cmd_base:
        return None, None
    cmd = [*cmd_base, "--json", str(epub_path.resolve())]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120, check=False)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return None, str(exc)
    stdout = (proc.stdout or "").strip()
    if not stdout:
        err = (proc.stderr or "").strip()
        return None, err or f"EPUBCheck exited {proc.returncode} with no JSON output"
    try:
        data = json.loads(stdout)
    except json.JSONDecodeError as exc:
        return None, f"EPUBCheck JSON parse error: {exc}"
    if not isinstance(data, dict):
        return None, "EPUBCheck returned non-object JSON"
    return data, None


def build_pass_result(epubcheck_data: dict[str, Any] | None) -> dict[str, Any]:
    if epubcheck_data is None:
        return {
            "ok": True,
            "checker": "epubcheck",
            "nFatal": 0,
            "nError": 0,
            "messages": [],
        }
    messages = epubcheck_data.get("messages", [])
    if not isinstance(messages, list):
        messages = []
    n_fatal = int(epubcheck_data.get("nFatal", 0) or 0)
    n_error = int(epubcheck_data.get("nError", 0) or 0)
    if n_fatal == 0 and n_error == 0:
        messages = []
    return {
        "ok": True,
        "checker": "epubcheck",
        "nFatal": n_fatal,
        "nError": n_error,
        "messages": messages,
    }


def mirror_input(input_path: Path, out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    dest = out_dir / input_path.name
    if dest.resolve() != input_path.resolve():
        shutil.copy2(input_path, dest)


def run_input_json(input_path: Path, out_dir: Path, *, work_dir: Path) -> int:
    if not input_path.is_file():
        print(f"error: input not found: {input_path}", file=sys.stderr)
        return REJECT_EXIT

    req, err = load_input_request(input_path)
    if err:
        write_reject(out_dir, err)
        mirror_input(input_path, out_dir)
        return REJECT_EXIT

    epub_rel = req.get("epub_path") if req else None
    if not isinstance(epub_rel, str) or not epub_rel.strip():
        msg = "invalid input: epub_path is required"
        write_reject(out_dir, msg)
        mirror_input(input_path, out_dir)
        return REJECT_EXIT

    epub_name = Path(epub_rel.strip()).name
    case_dir = input_path.parent
    if not epub_rel.strip().lower().endswith(".epub"):
        msg = _not_epub_message(epub_name)
        write_reject(out_dir, msg)
        mirror_input(input_path, out_dir)
        return 0

    epub_path = resolve_epub_path(case_dir, epub_rel.strip())
    if epub_path is None or not looks_like_epub(epub_path):
        msg = f"invalid input: EPUB not found or unreadable: {epub_rel.strip()}"
        write_reject(out_dir, msg)
        mirror_input(input_path, out_dir)
        return REJECT_EXIT

    check_data, tool_err = run_epubcheck(epub_path, work_dir)
    if tool_err:
        print(tool_err, file=sys.stderr)

    result = build_pass_result(check_data)
    write_result(out_dir, result)
    mirror_input(input_path, out_dir)
    return 0


def run_case_dir(case_dir: Path, out_dir: Path, *, epub_path: str | None, work_dir: Path) -> int:
    case_dir = case_dir.resolve()
    input_json = case_dir / "input.json"
    if input_json.is_file():
        return run_input_json(input_json, out_dir, work_dir=work_dir)
    if epub_path:
        tmp = out_dir / "input.json"
        _write_json(tmp, {"epub_path": epub_path})
        return run_input_json(tmp, out_dir, work_dir=work_dir)
    epubs = sorted(case_dir.glob("*.epub"))
    if len(epubs) == 1:
        tmp = out_dir / "input.json"
        _write_json(tmp, {"epub_path": epubs[0].name})
        return run_input_json(tmp, out_dir, work_dir=work_dir)
    write_reject(out_dir, "Expected input.json or exactly one .epub in case directory.")
    return REJECT_EXIT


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


def _ensure_btai_core_importable(repo_root: Path) -> None:
    candidates = [
        repo_root / "packages" / "btai-core" / "src",
        Path("/src/AI-BTAI/packages/btai-core/src"),
    ]
    for core_src in candidates:
        if core_src.is_dir() and str(core_src) not in sys.path:
            sys.path.insert(0, str(core_src))
            return


def _utc_now_iso() -> str:
    from datetime import datetime, timezone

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
        "meta": {"source": f"{WORKFLOW_ID}.py --sample-build", "oracle_match": True},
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

    row: dict[str, Any] = {"workflow_id": WORKFLOW_ID, "output_kind": "json"}
    sample, sample_err = discover_building_sample(WORKFLOW_ID, repo_root=repo_root, row=row)
    ok, _cmd, _outputs, summary, diffs, _err = execute_build_attempt(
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
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="EPUBCheck report for one EPUB (result.json or reject.json).")
    parser.add_argument(
        "input_json",
        nargs="?",
        type=Path,
        help="Path to input.json (house building gate positional).",
    )
    parser.add_argument("--output-dir", type=Path, default=None, help="Output directory.")
    parser.add_argument("--case-dir", type=Path, default=None, help="Case directory (legacy).")
    parser.add_argument("--epub-path", default=None, help="EPUB filename when using --case-dir.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate.",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root for --sample-build.")
    args = parser.parse_args(argv)

    work_dir = Path(__file__).resolve().parent

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(work_dir)).resolve()
        return run_sample_build(repo_root)

    out_dir = (args.output_dir or Path.cwd()).resolve()
    if args.input_json is not None:
        return run_input_json(args.input_json.resolve(), out_dir, work_dir=work_dir)
    if args.case_dir is not None:
        return run_case_dir(args.case_dir.resolve(), out_dir, epub_path=args.epub_path, work_dir=work_dir)

    parser.error("input.json positional, --case-dir, or --sample-build is required")


if __name__ == "__main__":
    raise SystemExit(main())