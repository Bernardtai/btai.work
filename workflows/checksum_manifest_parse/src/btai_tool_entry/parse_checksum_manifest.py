#!/usr/bin/env python3
"""Parse SHA256SUMS into checksum_manifest_parse.json (approach-direction contract)."""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

WORKFLOW_ID = "checksum_manifest_parse"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"

StyleHint = Literal["gnu", "bsd"] | None

_GNU_RE = re.compile(
    r"^(?P<hex>[0-9a-fA-F]{64}) (?P<marker>[ *])(?P<filename>.+)$"
)
_BSD_RE = re.compile(
    r"^SHA256 \((?P<filename>.+)\) = (?P<hex>[0-9a-fA-F]{64})$"
)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _json_text(doc: Any) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=2) + "\n"


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def read_manifest_lines(path: Path, encoding: str) -> list[tuple[int, str]]:
    text = path.read_text(encoding=encoding, errors="replace")
    return [(i, line) for i, line in enumerate(text.splitlines(), start=1)]


def _manifest_usable(lines: list[tuple[int, str]]) -> bool:
    if not lines:
        return False
    return any(line.strip() for _, line in lines)


def detect_style(lines: list[tuple[int, str]], hint: StyleHint) -> StyleHint:
    if hint in ("gnu", "bsd"):
        return hint
    for _, raw in lines:
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if _GNU_RE.match(stripped):
            return "gnu"
        if _BSD_RE.match(stripped):
            return "bsd"
    return "gnu"


def parse_manifest(
    lines: list[tuple[int, str]],
    *,
    style: StyleHint,
) -> tuple[dict[str, Any], int]:
    resolved = detect_style(lines, style)
    rows: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    seen: dict[str, int] = {}
    exit_code = 0

    for line_number, raw in lines:
        stripped = raw.strip()
        if not stripped:
            continue
        if stripped.startswith("#"):
            skipped.append({"line": line_number, "kind": "comment"})
            continue

        parsed: dict[str, Any] | None = None
        if resolved == "gnu":
            match = _GNU_RE.match(stripped)
            if match:
                marker = match.group("marker")
                parsed = {
                    "filename": match.group("filename").strip(),
                    "hex": match.group("hex").lower(),
                    "binary_marker": "*" if marker == "*" else " ",
                }
        elif resolved == "bsd":
            match = _BSD_RE.match(stripped)
            if match:
                parsed = {
                    "filename": match.group("filename").strip(),
                    "hex": match.group("hex").lower(),
                    "binary_marker": " ",
                }

        if parsed is None:
            skipped.append({"line": line_number, "kind": "unparsed"})
            continue

        name = parsed["filename"]
        seen[name] = seen.get(name, 0) + 1
        if seen[name] > 1:
            exit_code = 2
        rows.append(parsed)

    doc = {
        "algorithm": "sha256",
        "rows": rows,
        "skipped": skipped,
    }
    return doc, exit_code


def write_success(output_dir: Path, doc: dict[str, Any], *, write_md: bool) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    json_path = output_dir / "checksum_manifest_parse.json"
    json_path.write_text(_json_text(doc), encoding="utf-8")
    if not write_md:
        return
    md_path = output_dir / "checksum_manifest_parse.md"
    lines = [
        "# checksum_manifest_parse",
        "",
        f"- algorithm: `{doc['algorithm']}`",
        f"- parsed rows: {len(doc['rows'])}",
        f"- skipped lines: {len(doc['skipped'])}",
        "",
        "| filename | hex | binary_marker |",
        "| --- | --- | --- |",
    ]
    for row in doc["rows"]:
        lines.append(f"| {row['filename']} | `{row['hex']}` | {row['binary_marker']!r} |")
    if doc["skipped"]:
        lines.extend(["", "## skipped", ""])
        for item in doc["skipped"]:
            lines.append(f"- line {item['line']}: {item['kind']}")
    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def run(
    input_path: Path,
    output_dir: Path,
    *,
    encoding: str = "utf-8",
    style: StyleHint = None,
    write_md: bool = True,
) -> int:
    if not input_path.is_file():
        write_reject(output_dir, REJECT_ERROR)
        return 0

    try:
        lines = read_manifest_lines(input_path, encoding)
    except OSError:
        write_reject(output_dir, REJECT_ERROR)
        return 0

    if not _manifest_usable(lines):
        write_reject(output_dir, REJECT_ERROR)
        return 0

    doc, exit_code = parse_manifest(lines, style=style)
    write_success(output_dir, doc, write_md=write_md)
    return exit_code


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
        "meta": {"source": "parse_checksum_manifest.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/checksum_manifest_parse.json",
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
        description="Parse SHA256SUMS into checksum_manifest_parse.json. Does not recompute hashes.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to SHA256SUMS")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for checksum_manifest_parse.json or reject.json",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Optional exact path for checksum_manifest_parse.json",
    )
    parser.add_argument("--encoding", default="utf-8", help="Text encoding for the manifest")
    parser.add_argument(
        "--style",
        choices=("gnu", "bsd"),
        default=None,
        help="Line format (default: detect from first checksum line)",
    )
    parser.add_argument(
        "--no-md",
        action="store_true",
        help="Do not write checksum_manifest_parse.md",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    input_path = args.input.resolve()
    output_dir = args.output_dir.resolve()
    if args.output:
        output_dir = args.output.resolve().parent
    return run(
        input_path,
        output_dir,
        encoding=args.encoding,
        style=args.style,
        write_md=not args.no_md,
    )


if __name__ == "__main__":
    raise SystemExit(main())