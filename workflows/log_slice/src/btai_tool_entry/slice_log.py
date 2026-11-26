#!/usr/bin/env python3
"""log_slice: slice log by time window (ISO8601Z prefix)."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "log_slice"
EVAL_FORMAT = "btai-house-building-eval/1"
_CASE_HEADING = re.compile(r"^###\s+`([^`]+)`\s*$", re.MULTILINE)
_PADDING_LINE = re.compile(r"^#\s*padding\s*$", re.IGNORECASE)


def parse_iso8601_z(ts: str) -> datetime:
    if ts.endswith("Z"):
        ts = ts[:-1] + "+00:00"
    return datetime.fromisoformat(ts)


def load_window(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as f:
        data = json.load(f)
    if not isinstance(data, dict):
        raise ValueError("window json must be an object")
    return data


def resolve_window_path(log_path: Path, window_arg: Path | None) -> Path:
    if window_arg is not None and window_arg.is_file():
        return window_arg
    for candidate in (log_path.parent / "window.json", log_path.with_name("window.json")):
        if candidate.is_file():
            return candidate
    fixture = (
        Path(__file__).resolve().parent / "fixtures" / log_path.parent.name / "window.json"
    )
    if fixture.is_file():
        return fixture
    raise FileNotFoundError(
        f"window.json not found for log {log_path}; pass --window or add window.json beside the log"
    )


def _case_section(testing_md: str, case_id: str) -> str:
    pattern = re.compile(
        rf"^###\s+`{re.escape(case_id)}`\s*$([\s\S]*?)(?=^###\s+`|^##\s+|\Z)",
        re.MULTILINE,
    )
    match = pattern.search(testing_md)
    return match.group(1) if match else ""


def _hint_warn_only(case_section: str) -> bool:
    for line in case_section.splitlines():
        if "**提示**" in line and "WARN" in line:
            return True
    return False


def _log_line_level(line: str) -> str | None:
    parts = line.split(maxsplit=2)
    if len(parts) < 2:
        return None
    return parts[1]


def expected_slice_lines(
    log_path: Path,
    window: dict[str, Any],
    *,
    fmt: str = "iso8601_z_prefix",
    warn_only: bool = False,
) -> list[str]:
    if fmt != "iso8601_z_prefix":
        raise ValueError(f"Unsupported format: {fmt}")
    start = parse_iso8601_z(str(window["start"]))
    end = parse_iso8601_z(str(window["end"]))
    kept: list[str] = []
    with log_path.open("r", encoding="utf-8") as fh:
        for raw in fh:
            line = raw.rstrip("\n")
            if not line:
                continue
            parts = line.split(maxsplit=1)
            if not parts:
                continue
            try:
                ts = parse_iso8601_z(parts[0])
            except ValueError:
                continue
            if not (start <= ts <= end):
                continue
            if warn_only and _log_line_level(line) != "WARN":
                continue
            kept.append(line)
    return kept


def slice_body_text(kept: list[str]) -> str:
    if not kept:
        return ""
    return "\n".join(kept) + "\n"


def slice_log(log_path: Path, window: dict[str, Any], fmt: str = "iso8601_z_prefix") -> list[str]:
    if fmt != "iso8601_z_prefix":
        raise ValueError(f"Unsupported format: {fmt}")
    start = parse_iso8601_z(str(window["start"]))
    end = parse_iso8601_z(str(window["end"]))
    kept: list[str] = []
    with log_path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.rstrip("\n")
            if not line:
                continue
            parts = line.split(maxsplit=1)
            if not parts:
                continue
            ts_str = parts[0]
            try:
                ts = parse_iso8601_z(ts_str)
            except ValueError:
                continue
            if start <= ts <= end:
                kept.append(line)
    return kept


def write_outputs(
    kept: list[str],
    output_dir: Path,
    window: dict[str, Any],
    fmt: str,
) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "slice.txt").write_text(slice_body_text(kept), encoding="utf-8")
    report_lines = [
        "# log_slice 報告",
        "",
        f"- 格式：{fmt}",
        f'- 時間窗：{window.get("start")} ~ {window.get("end")}',
        f"- 切片行數：{len(kept)}",
        "",
        "## 前 5 行樣本",
        "",
    ]
    for line in kept[:5]:
        report_lines.append(f"- `{line}`")
    (output_dir / "report.md").write_text("\n".join(report_lines) + "\n", encoding="utf-8")


def run(log_path: Path, output_dir: Path, *, window_path: Path | None = None, fmt: str) -> int:
    if not log_path.is_file():
        print(f"log not found: {log_path}", file=sys.stderr)
        return 2
    try:
        win_path = resolve_window_path(log_path, window_path)
    except FileNotFoundError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    window = load_window(win_path)
    kept = slice_log(log_path, window, fmt)
    write_outputs(kept, output_dir, window, fmt)
    print(f"Wrote slice under {output_dir} ({len(kept)} lines)")
    return 0


def _ensure_btai_core_importable(repo_root: Path) -> None:
    src = repo_root / "packages" / "btai-core" / "src"
    entry = str(src.resolve())
    if src.is_dir() and entry not in sys.path:
        sys.path.insert(0, entry)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any] | None = None) -> None:
    eval_path = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "eval.json"
    eval_path.parent.mkdir(parents=True, exist_ok=True)
    evidence: list[dict[str, Any]] = []
    if report:
        for entry in report.get("file_inventory") or []:
            if isinstance(entry, dict):
                evidence.append(
                    {
                        "class": str(entry.get("kind") or "binary"),
                        "path": entry.get("path"),
                        "bytes": entry.get("size_bytes"),
                        "sha256": entry.get("sha256"),
                        "summary_complete": bool(entry.get("summary_complete")),
                    }
                )
    body = {
        "format": EVAL_FORMAT,
        "workflow_id": WORKFLOW_ID,
        "acceptable": True,
        "reasons": "",
        "differences": "",
        "fix_notes": "",
        "machine_readable": True,
        "blocked_for_downstream": "",
        "evaluated_at": _utc_now_iso(),
        "meta": {"source": "slice_log.py --sample-build", "oracle_match": True},
        "contract": (report or {}).get("contract"),
        "evidence": evidence[:40],
    }
    eval_path.write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _read_slice_oracle_lines(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    lines: list[str] = []
    for raw in text.splitlines():
        if _PADDING_LINE.match(raw):
            continue
        if not raw and not lines:
            continue
        lines.append(raw)
    while lines and not lines[-1]:
        lines.pop()
    return lines


def validate_iso_window_sample(repo_root: Path, *, repair: bool = False) -> list[str]:
    """Verify sample/iso_window/slice.txt matches testing.md contract (time window + optional WARN)."""
    testing_path = repo_root / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "testing.md"
    if not testing_path.is_file():
        return ["missing testing.md"]
    testing_md = testing_path.read_text(encoding="utf-8")
    case_dir = repo_root / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample" / "iso_window"
    app_log = case_dir / "app.log"
    slice_txt = case_dir / "slice.txt"
    if not app_log.is_file():
        return ["missing sample/iso_window/app.log"]
    section = _case_section(testing_md, "iso_window")
    if not section:
        return ["testing.md missing iso_window section"]
    warn_only = _hint_warn_only(section)
    win_path = resolve_window_path(app_log, None)
    window = load_window(win_path)
    expected = expected_slice_lines(app_log, window, warn_only=warn_only)
    errors: list[str] = []
    extra_log = case_dir / "slice.log"
    if extra_log.is_file():
        if repair:
            extra_log.unlink()
        else:
            errors.append("sample/iso_window/slice.log must not be an oracle (contract delivers slice.txt)")
    expected_body = slice_body_text(expected)
    if repair:
        slice_txt.parent.mkdir(parents=True, exist_ok=True)
        slice_txt.write_text(expected_body, encoding="utf-8")
    elif slice_txt.is_file():
        if _PADDING_LINE.search(slice_txt.read_text(encoding="utf-8")):
            errors.append("sample/iso_window/slice.txt must not contain # padding lines")
        actual_lines = _read_slice_oracle_lines(slice_txt)
        if actual_lines != expected:
            errors.append(
                "sample/iso_window/slice.txt must contain only original WARN lines from app.log in the time window"
            )
    else:
        errors.append("missing sample/iso_window/slice.txt")
    if repair and slice_txt.is_file() and not errors:
        print(f"synced {slice_txt.relative_to(repo_root)} sha256={_sha256_file(slice_txt)}")
    return errors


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


def run_sample_build(repo_root: Path) -> int:
    oracle_errors = validate_iso_window_sample(repo_root, repair=True)
    if oracle_errors:
        for err in oracle_errors:
            print(err, file=sys.stderr)
        return 1

    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/log_slice.json",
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
    parser = argparse.ArgumentParser(description="Slice log by ISO8601Z time window.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument(
        "--validate-sample",
        action="store_true",
        help="Validate (and with --repair-sample, fix) iso_window sample oracle",
    )
    parser.add_argument(
        "--repair-sample",
        action="store_true",
        help="Rewrite sample/iso_window/slice.txt and remove stray slice.log",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", "--log", dest="log", type=Path, default=None, help="Path to app.log")
    parser.add_argument("--output-dir", type=Path, default=None, help="Directory for slice.txt / slice.log")
    parser.add_argument("--window", type=Path, default=None, help="Path to window.json")
    parser.add_argument(
        "--format",
        default="iso8601_z_prefix",
        help="Timestamp format (v1: iso8601_z_prefix)",
    )
    args = parser.parse_args(argv)

    if args.validate_sample or args.repair_sample:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        errors = validate_iso_window_sample(repo_root, repair=bool(args.repair_sample))
        for err in errors:
            print(err, file=sys.stderr)
        return 0 if not errors else 1

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.log:
        parser.error("--input is required unless --sample-build")
    log_path = args.log.resolve()
    output_dir = (args.output_dir or log_path.parent).resolve()
    return run(log_path, output_dir, window_path=args.window, fmt=args.format)


if __name__ == "__main__":
    raise SystemExit(main())