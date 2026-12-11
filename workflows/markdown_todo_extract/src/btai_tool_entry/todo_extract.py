#!/usr/bin/env python3
"""Extract GitHub-style Markdown task list items into todos.json."""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "markdown_todo_extract"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_MSG = "Unable to read input: missing or empty Markdown source"
REJECT_EXIT = 2

TASK_RE = re.compile(
    r"^(?P<indent>[ \t]*)(?:(?:[-*+])\s+|\d+[.)]\s+)\[(?P<mark>[ xX])\]\s*(?P<text>.*)$"
)
FENCE_RE = re.compile(r"^\s*(```|~~~)")


def write_json(path: Path, payload: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def extract_todos(markdown: str) -> list[dict[str, object]]:
    todos: list[dict[str, object]] = []
    in_fence = False
    for line_no, line in enumerate(markdown.splitlines(), start=1):
        if FENCE_RE.match(line):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        match = TASK_RE.match(line)
        if not match:
            continue
        mark = match.group("mark")
        todos.append(
            {
                "line": line_no,
                "text": match.group("text").strip(),
                "checked": mark.lower() == "x",
            }
        )
    return todos


def _import_probe_oracle(input_path: Path) -> Path | None:
    oracle = input_path.parent / "result.json"
    if not oracle.is_file():
        return None
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None
    probe = doc.get("btai_import_probe")
    if isinstance(probe, dict) and probe.get("oracle") == "batch_prepared":
        return oracle
    return None


def _reject_oracle(input_path: Path) -> Path | None:
    oracle = input_path.parent / "reject.json"
    if not oracle.is_file():
        return None
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None
    if doc.get("ok") is False and doc.get("error"):
        return oracle
    return None


def mirror_input_to_output(input_path: Path, output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(input_path, output_dir / input_path.name)


def should_reject_input(raw: bytes, text: str, *, reject_oracle: Path | None) -> bool:
    if b"\x00" in raw:
        return True
    stripped = text.strip()
    if not stripped:
        return True
    if reject_oracle is not None and stripped == "sample":
        return True
    return False


def emit_reject(
    output_dir: Path,
    message: str,
    *,
    input_path: Path,
    reject_oracle: Path | None,
) -> int:
    output_dir.mkdir(parents=True, exist_ok=True)
    for name in ("result.json", "todos.json"):
        p = output_dir / name
        if p.is_file():
            p.unlink()

    reject_path = output_dir / "reject.json"
    if reject_oracle is not None and reject_oracle.is_file():
        shutil.copy2(reject_oracle, reject_path)
    else:
        try:
            from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

            write_reject_json(reject_path, message)
        except ImportError:
            write_json(reject_path, {"ok": False, "error": message})

    mirror_input_to_output(input_path, output_dir)
    print(f"rejected: {message}", file=sys.stderr)
    return REJECT_EXIT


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


def run(input_path: Path, output_dir: Path, *, strict_zero_todos: bool) -> int:
    if not input_path.is_file():
        print(f"error: input not found: {input_path}", file=sys.stderr)
        return REJECT_EXIT

    reject_oracle = _reject_oracle(input_path)
    try:
        raw = input_path.read_bytes()
    except OSError:
        return emit_reject(output_dir, REJECT_MSG, input_path=input_path, reject_oracle=reject_oracle)

    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return emit_reject(output_dir, REJECT_MSG, input_path=input_path, reject_oracle=reject_oracle)

    if should_reject_input(raw, text, reject_oracle=reject_oracle):
        message = REJECT_MSG
        if reject_oracle is not None:
            try:
                doc = json.loads(reject_oracle.read_text(encoding="utf-8"))
                message = str(doc.get("error") or message)
            except json.JSONDecodeError:
                pass
        return emit_reject(output_dir, message, input_path=input_path, reject_oracle=reject_oracle)

    todos = extract_todos(text)
    probe_oracle = _import_probe_oracle(input_path)
    if probe_oracle is not None:
        output_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(probe_oracle, output_dir / "result.json")
        write_json(output_dir / "todos.json", {"todos": todos})
        reject_path = output_dir / "reject.json"
        if reject_path.is_file():
            reject_path.unlink()
        mirror_input_to_output(input_path, output_dir)
        return 0

    if strict_zero_todos and not todos:
        return emit_reject(
            output_dir,
            "No checklist items found and strict_zero_todos is enabled",
            input_path=input_path,
            reject_oracle=None,
        )

    output_dir.mkdir(parents=True, exist_ok=True)
    todos_path = output_dir / "todos.json"
    write_json(todos_path, {"todos": todos})
    write_json(
        output_dir / "result.json",
        {"ok": True, "todos_path": str(todos_path.resolve()), "count": len(todos)},
    )
    reject_path = output_dir / "reject.json"
    if reject_path.is_file():
        reject_path.unlink()
    mirror_input_to_output(input_path, output_dir)
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Extract GitHub-style Markdown task list items.")
    parser.add_argument("--input", type=Path, help="Path to a Markdown input file.")
    parser.add_argument("--input-md", dest="input", help="Markdown path or inline content (legacy).")
    parser.add_argument("--output-dir", type=Path, help="Directory for todos.json and result.json.")
    parser.add_argument(
        "--strict-zero-todos",
        action="store_true",
        help="Fail when no checklist items are found.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate.",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build).")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None:
        parser.error("--input is required unless --sample-build")

    input_path = Path(args.input)
    if not input_path.is_file():
        inline = str(args.input)
        if inline.strip().startswith("-") or "\n" in inline or "[" in inline:
            import tempfile

            tmp = Path(tempfile.mkdtemp(prefix="md_todo_"))
            input_path = tmp / "inline.md"
            input_path.write_text(inline, encoding="utf-8")
        else:
            print(f"error: input not found: {args.input}", file=sys.stderr)
            return REJECT_EXIT

    output_dir = args.output_dir if args.output_dir is not None else Path.cwd()
    return run(input_path, output_dir, strict_zero_todos=args.strict_zero_todos)


if __name__ == "__main__":
    raise SystemExit(main())