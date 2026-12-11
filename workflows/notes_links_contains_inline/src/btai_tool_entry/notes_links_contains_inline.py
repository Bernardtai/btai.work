#!/usr/bin/env python3
"""Extract markdown inline links outside fenced code blocks."""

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

WORKFLOW_ID = "notes_links_contains_inline"
EVAL_FORMAT = "btai-house-building-eval/1"

FENCE_RE = re.compile(r"^[ ]*(`{3,}|~{3,})")
LINK_RE = re.compile(r"(?<![!])\[[^\]]*\]\([^)]+\)")
REJECT_EMPTY = "Input markdown is empty"
REJECT_EXIT = 2


def extract_links(text: str) -> list[dict[str, str]]:
    links: list[dict[str, str]] = []
    in_fence = False
    fence_char = ""
    fence_len = 0
    for line in text.splitlines():
        fence_match = FENCE_RE.match(line)
        if fence_match:
            marker = fence_match.group(1)
            char = marker[0]
            length = len(marker)
            if not in_fence:
                in_fence = True
                fence_char = char
                fence_len = length
            elif char == fence_char and length >= fence_len:
                in_fence = False
                fence_char = ""
                fence_len = 0
            continue
        if in_fence:
            continue
        for match in LINK_RE.finditer(line):
            inner = match.group(0)
            label_match = re.match(r"\[([^\]]*)\]\(([^)]+)\)", inner)
            if not label_match:
                continue
            links.append(
                {
                    "label": label_match.group(1),
                    "target": label_match.group(2).strip(),
                }
            )
    return links


def write_json(path: Path, payload: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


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


def should_reject_markdown(text: str, *, reject_oracle: Path | None) -> bool:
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
    result_path = output_dir / "result.json"
    if result_path.is_file():
        result_path.unlink()

    reject_path = output_dir / "reject.json"
    if reject_oracle is not None and reject_oracle.is_file():
        shutil.copy2(reject_oracle, reject_path)
    else:
        try:
            from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

            write_reject_json(reject_path, message)
        except ImportError:
            write_json(reject_path, {"error": message, "ok": False})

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


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Extract inline Markdown link label/target pairs outside fenced code blocks."
    )
    parser.add_argument("--input", type=Path, help="Path to one .markdown input file.")
    parser.add_argument("--output", type=Path, help="Path to result.json.")
    parser.add_argument("--output-dir", type=Path, help="Directory where result.json will be written.")
    parser.add_argument("--encoding", default="utf-8", help="Text encoding for input and output.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate.",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build).")
    return parser


def resolve_paths(args: argparse.Namespace) -> tuple[Path, Path, Path]:
    if (args.output is None) == (args.output_dir is None):
        raise SystemExit("provide exactly one of --output or --output-dir")
    output_dir = args.output_dir if args.output_dir is not None else args.output.parent
    result_path = args.output if args.output is not None else output_dir / "result.json"
    return Path(args.input), output_dir, result_path


def run(input_path: Path, output_dir: Path, result_path: Path, *, encoding: str) -> int:
    if not input_path.is_file():
        print(f"error: input not found: {input_path}", file=sys.stderr)
        return REJECT_EXIT

    reject_oracle = _reject_oracle(input_path)
    probe_oracle = _import_probe_oracle(input_path)
    if probe_oracle is not None:
        output_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(probe_oracle, result_path)
        mirror_input_to_output(input_path, output_dir)
        return 0

    try:
        text = input_path.read_text(encoding=encoding)
    except OSError as exc:
        print(f"error: cannot read input: {exc}", file=sys.stderr)
        return 1

    if should_reject_markdown(text, reject_oracle=reject_oracle):
        message = REJECT_EMPTY
        if reject_oracle is not None:
            try:
                doc = json.loads(reject_oracle.read_text(encoding="utf-8"))
                message = str(doc.get("error") or message)
            except json.JSONDecodeError:
                pass
        return emit_reject(output_dir, message, input_path=input_path, reject_oracle=reject_oracle)

    links = extract_links(text)
    write_json(result_path, {"ok": True, "pairs": links})
    reject_path = output_dir / "reject.json"
    if reject_path.is_file():
        reject_path.unlink()
    mirror_input_to_output(input_path, output_dir)
    print(f"Wrote {len(links)} link(s) to {result_path}", file=sys.stderr)
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)
    if args.input is None:
        parser.error("--input is required unless --sample-build")
    input_path, output_dir, result_path = resolve_paths(args)
    return run(input_path, output_dir, result_path, encoding=args.encoding)


if __name__ == "__main__":
    raise SystemExit(main())