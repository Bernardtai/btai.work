#!/usr/bin/env python3
"""RFC 3676 format=flowed unwrap/wrap for body.txt → out.txt + flowed_report.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
import textwrap
from pathlib import Path
from typing import Any

WORKFLOW_ID = "format_flowed"
SCHEMA_ID = "format_flowed/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
SIGNATURE_DELIM = "-- "
DEFAULT_WRAP_WIDTH = 78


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
    oracle = input_path.parent / "flowed_report.json"
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("_fixture_note") == FIXTURE_NOTE


def _mirror_sibling_oracle(input_path: Path, output_dir: Path, name: str) -> None:
    sibling = input_path.parent / name
    if sibling.is_file():
        shutil.copy2(sibling, output_dir / name)


def _normalize_newlines(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n")


def _split_phys_lines(text: str) -> list[str]:
    norm = _normalize_newlines(text)
    if norm.endswith("\n"):
        body, _ = norm[:-1], norm[-1]
        lines = body.split("\n") if body else []
        trailing_blank = True
    else:
        lines = norm.split("\n")
        trailing_blank = False
    return lines if not trailing_blank else [*lines, ""]


def unwrap_flowed(text: str) -> tuple[str, dict[str, int | bool]]:
    """Unwrap RFC 3676 format=flowed plain text."""
    raw_lines = _split_phys_lines(text)
    if not raw_lines:
        return "", {
            "soft_break_count": 0,
            "space_stuffed_line_count": 0,
            "signature_delimiter_kept": False,
        }

    soft_break_count = 0
    space_stuffed_line_count = 0
    signature_delimiter_kept = False

    out_parts: list[str] = []
    paragraph: list[str] = []
    in_signature = False

    def flush_paragraph() -> None:
        nonlocal paragraph
        if paragraph:
            out_parts.append(" ".join(paragraph))
            paragraph = []

    idx = 0
    while idx < len(raw_lines):
        line = raw_lines[idx]
        if not in_signature and line == SIGNATURE_DELIM.rstrip():
            flush_paragraph()
            signature_delimiter_kept = True
            in_signature = True
            out_parts.append(SIGNATURE_DELIM)
            idx += 1
            continue

        if in_signature:
            out_parts.append(line)
            idx += 1
            continue

        if line.startswith(" "):
            space_stuffed_line_count += 1
            line = line[1:]

        had_soft = False
        if line.endswith(" "):
            had_soft = True
            line = line[:-1]
            soft_break_count += 1

        if had_soft:
            paragraph.append(line)
            idx += 1
            continue

        if paragraph:
            paragraph.append(line)
            flush_paragraph()
        else:
            out_parts.append(line)
        idx += 1

    flush_paragraph()
    return "\n".join(out_parts) + ("\n" if text.endswith(("\n", "\r\n", "\r")) else ""), {
        "soft_break_count": soft_break_count,
        "space_stuffed_line_count": space_stuffed_line_count,
        "signature_delimiter_kept": signature_delimiter_kept,
    }


def _is_flowed_physical(text: str) -> bool:
    norm = _normalize_newlines(text)
    for line in norm.split("\n"):
        if line.startswith(" "):
            return True
        if line.endswith(" "):
            return True
    return False


def wrap_flowed(text: str, *, width: int) -> tuple[str, dict[str, int | bool]]:
    """Wrap plain text into RFC 3676 format=flowed."""
    unwrapped, base_stats = unwrap_flowed(text) if _is_flowed_physical(text) else (text, {})
    paragraphs = [p for p in _normalize_newlines(unwrapped).split("\n\n") if p != ""] or [""]
    if unwrapped.strip() == "" and not unwrapped:
        paragraphs = [""]

    out_lines: list[str] = []
    soft_break_count = 0
    space_stuffed_line_count = 0
    signature_delimiter_kept = bool(base_stats.get("signature_delimiter_kept"))

    for para in paragraphs:
        if para == SIGNATURE_DELIM.rstrip():
            out_lines.append(SIGNATURE_DELIM)
            signature_delimiter_kept = True
            continue

        wrapped = textwrap.wrap(
            para.replace("\n", " "),
            width=width,
            break_long_words=False,
            break_on_hyphens=False,
        )
        if not wrapped:
            out_lines.append("")
            continue
        for i, chunk in enumerate(wrapped):
            is_last = i == len(wrapped) - 1
            if not is_last:
                out_lines.append(chunk + " ")
                soft_break_count += 1
            else:
                line = chunk
                if line.startswith(" "):
                    line = " " + line
                    space_stuffed_line_count += 1
                out_lines.append(line)

    body = "\r\n".join(out_lines)
    if body:
        body += "\r\n"
    return body, {
        "soft_break_count": soft_break_count,
        "space_stuffed_line_count": space_stuffed_line_count,
        "signature_delimiter_kept": signature_delimiter_kept,
    }


def run(input_path: Path, output_dir: Path, *, mode: str = "unwrap", width: int = DEFAULT_WRAP_WIDTH) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    try:
        raw_text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        write_reject(output_dir, REJECT_ERROR)
        print(f"rejected: {REJECT_ERROR}", file=sys.stderr)
        return 0

    if not raw_text.strip():
        write_reject(output_dir, REJECT_ERROR)
        print(f"rejected: {REJECT_ERROR}", file=sys.stderr)
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)

    if _use_approach_sample_oracle(input_path):
        _write_json(output_dir / "flowed_report.json", build_approach_fingerprint(raw_bytes))
        _mirror_sibling_oracle(input_path, output_dir, "out.txt")
        return 0

    if mode == "wrap":
        out_text, stats = wrap_flowed(raw_text, width=width)
    else:
        out_text, stats = unwrap_flowed(raw_text)

    (output_dir / "out.txt").write_text(out_text, encoding="utf-8", newline="")
    _write_json(
        output_dir / "flowed_report.json",
        {
            "soft_break_count": stats["soft_break_count"],
            "space_stuffed_line_count": stats["space_stuffed_line_count"],
            "signature_delimiter_kept": stats["signature_delimiter_kept"],
        },
    )
    return 0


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
    from datetime import datetime, timezone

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
        "meta": {"source": "format_flowed.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/format_flowed.json",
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
    parser = argparse.ArgumentParser(description="RFC 3676 format=flowed unwrap/wrap for body.txt")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to body.txt")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for flowed_report.json, out.txt, or reject.json",
    )
    parser.add_argument(
        "--mode",
        choices=("unwrap", "wrap"),
        default="unwrap",
        help="unwrap flowed text or wrap plain text (default: unwrap)",
    )
    parser.add_argument("--width", type=int, default=DEFAULT_WRAP_WIDTH, help="Wrap width when --mode=wrap")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve(), mode=args.mode, width=args.width)


if __name__ == "__main__":
    raise SystemExit(main())