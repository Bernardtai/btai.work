#!/usr/bin/env python3
"""Remove ANSI SGR color codes and write plain text."""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "ansi_strip"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"

ANSI_SGR_RE = re.compile(r"\x1b\[[0-9;]*m")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def strip_ansi(text: str) -> tuple[str, int]:
    matches = ANSI_SGR_RE.findall(text)
    return ANSI_SGR_RE.sub("", text), len(matches)


def has_cjk(text: str) -> bool:
    return any(0x3400 <= ord(ch) <= 0x9FFF for ch in text)


def choose_lang(explicit: str | None, data_text: str) -> str:
    if explicit and explicit != "auto":
        return explicit
    return "zh" if has_cjk(data_text) else "en"


def labels(lang: str) -> dict[str, str]:
    if lang == "zh":
        return {
            "title": "ANSI 去色報告",
            "input": "輸入檔",
            "output": "輸出檔",
            "removed": "移除序列數",
            "in_bytes": "輸入位元組",
            "out_bytes": "輸出位元組",
            "lines": "輸出行數",
            "lang": "報告語言",
            "done": "已寫出 {path}，移除 {removed} 個 ANSI SGR 序列。",
            "missing": "找不到輸入檔：{path}",
        }
    return {
        "title": "ANSI Strip Report",
        "input": "Input file",
        "output": "Output file",
        "removed": "Removed sequences",
        "in_bytes": "Input bytes",
        "out_bytes": "Output bytes",
        "lines": "Output lines",
        "lang": "Report language",
        "done": "Wrote {path}; removed {removed} ANSI SGR sequence(s).",
        "missing": "Input file not found: {path}",
    }


def write_report(
    path: Path,
    lang: str,
    in_path: Path,
    out_path: Path,
    removed: int,
    in_bytes: int,
    out_bytes: int,
    line_count: int,
    encoding: str,
) -> None:
    L = labels(lang)
    lines = [
        f"# {L['title']}",
        "",
        f"- {L['input']}: `{in_path}`",
        f"- {L['output']}: `{out_path}`",
        f"- {L['removed']}: {removed}",
        f"- {L['in_bytes']}: {in_bytes}",
        f"- {L['out_bytes']}: {out_bytes}",
        f"- {L['lines']}: {line_count}",
        f"- {L['lang']}: {lang}",
        "",
    ]
    path.write_text("\n".join(lines), encoding=encoding)


def read_log_text(path: Path, encoding: str) -> str:
    if not path.is_file():
        raise OSError(f"input file not found: {path}")
    raw = path.read_text(encoding=encoding)
    if not raw.strip():
        raise ValueError(REJECT_ERROR)
    return raw


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def run(
    in_path: Path,
    out_path: Path,
    *,
    encoding: str = "utf-8",
    report_path: Path | None = None,
    lang_mode: str = "auto",
) -> int:
    raw = read_log_text(in_path, encoding)
    in_bytes = in_path.stat().st_size
    plain, removed = strip_ansi(raw)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(plain, encoding=encoding)
    out_bytes = len(plain.encode(encoding))
    line_count = len(plain.splitlines())
    lang = choose_lang(lang_mode, raw)

    if report_path is not None:
        write_report(report_path, lang, in_path, out_path, removed, in_bytes, out_bytes, line_count, encoding)

    L = labels(lang)
    print(L["done"].format(path=out_path, removed=removed))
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
        "meta": {"source": "ansi_strip.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/ansi_strip.json",
        "output_kind": "txt",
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
    parser = argparse.ArgumentParser(description="Strip ANSI SGR color codes from a text file.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to input log.txt")
    parser.add_argument("--output", type=Path, default=None, help="Path to plain.txt or reject.json")
    parser.add_argument("--report", default="", help="Optional markdown report path")
    parser.add_argument("--encoding", default="utf-8", help="Text encoding")
    parser.add_argument("--lang", default="auto", choices=["auto", "zh", "en"], help="Report language policy")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    in_path = args.input.resolve()
    out_path = args.output.resolve()
    report_path = Path(args.report).resolve() if args.report else None

    try:
        return run(in_path, out_path, encoding=args.encoding, report_path=report_path, lang_mode=args.lang)
    except ValueError as exc:
        msg = str(exc)
        if out_path.name == "reject.json":
            write_reject(out_path, msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2
    except OSError as exc:
        lang = choose_lang(args.lang, "")
        L = labels(lang)
        if not in_path.exists():
            print(L["missing"].format(path=in_path))
            return 2
        print(str(exc), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())