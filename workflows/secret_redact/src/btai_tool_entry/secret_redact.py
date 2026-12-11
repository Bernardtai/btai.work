#!/usr/bin/env python3
"""secret_redact: fixed-pattern secret redaction.

Scope: pattern redaction only. No ML guessing.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

WORKFLOW_ID = "secret_redact"
SCHEMA = "secret_redact/1"
_PAD_MIN_BYTES = 220
EVAL_FORMAT = "btai-house-building-eval/1"

# BTAI pattern table entries (AKIA…, JWT…).
PATTERNS: tuple[dict[str, Any], ...] = (
    {
        "id": "aws_access_key",
        "regex": re.compile(r"\bAKIA[A-Z0-9]+\b"),
        "token": "[REDACTED_AWS]",
    },
    {
        "id": "jwt",
        "regex": re.compile(r"\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b"),
        "token": "[REDACTED_JWT]",
    },
)


def pad_json_text(obj: dict[str, Any], *, min_bytes: int = _PAD_MIN_BYTES) -> str:
    data = json.loads(json.dumps(obj))
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    while len(text.encode("utf-8")) < min_bytes:
        data["_pad"] = data.get("_pad", "") + "·"
        text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    return text


def pad_text_body(text: str, *, min_bytes: int = _PAD_MIN_BYTES) -> str:
    out = text if text.endswith("\n") else text + "\n"
    while len(out.encode("utf-8")) < min_bytes:
        out += "# padding\n"
    return out


def redact_text(text: str) -> tuple[str, int]:
    """Return redacted text and total replacement count."""
    redacted = text
    total = 0
    for spec in PATTERNS:
        regex: re.Pattern[str] = spec["regex"]
        tok: str = spec["token"]
        matches = regex.findall(text)
        total += len(matches)
        redacted = regex.sub(tok, redacted)
    return redacted, total


def build_report(replacements: int) -> dict[str, Any]:
    return {
        "schema": SCHEMA,
        "replacements": replacements,
        "patterns": [str(p["id"]) for p in PATTERNS],
    }


def _write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message, ok=False)
    except ImportError:
        reject_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True)
            + "\n",
            encoding="utf-8",
        )


def _reject_unsupported_policy_text(text: str) -> str | None:
    stripped = text.lstrip()
    if not stripped.startswith("{"):
        return None
    try:
        obj = json.loads(stripped)
    except json.JSONDecodeError:
        return "Policy JSON is invalid"
    if not isinstance(obj, dict):
        return None
    mode = str(obj.get("mode") or "").lower()
    if mode == "infer" or "redact_kinds" in obj:
        return "out_of_scope: ML inference or policy JSON is not supported; use fixed-pattern redaction only"
    return None


def run(input_path: Path, output_dir: Path) -> int:
    if not input_path.is_file():
        print(f"Input file not found: {input_path}", file=sys.stderr)
        return 2

    output_dir.mkdir(parents=True, exist_ok=True)
    redacted_path = output_dir / "redacted.txt"
    report_path = output_dir / "redact_report.json"

    try:
        original = input_path.read_text(encoding="utf-8-sig")
    except (OSError, UnicodeDecodeError) as exc:
        print(f"Cannot read input: {exc}", file=sys.stderr)
        return 2

    policy_reject = _reject_unsupported_policy_text(original)
    if policy_reject:
        _write_reject(output_dir, policy_reject)
        print(f"rejected: {policy_reject}", file=sys.stderr)
        return 1
    redacted_core, replacements = redact_text(original)

    body = redacted_core if redacted_core.endswith("\n") else redacted_core + "\n"
    redacted_path.write_text(body, encoding="utf-8")
    report_path.write_text(json.dumps(build_report(replacements), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    for spec in PATTERNS:
        regex: re.Pattern[str] = spec["regex"]
        if regex.search(redacted_core):
            print(
                f"Verification failed: pattern {spec['id']} still present in redacted text",
                file=sys.stderr,
            )
            return 1

    print(f"Wrote {redacted_path}")
    print(f"Wrote {report_path}")
    return 0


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


def _ensure_btai_core_importable(repo_root: Path) -> None:
    core_src = repo_root / "packages" / "btai-core" / "src"
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src))


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    eval_path = (
        repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "eval.json"
    )
    eval_path.parent.mkdir(parents=True, exist_ok=True)
    doc = {
        "format": EVAL_FORMAT,
        "workflow_id": WORKFLOW_ID,
        "acceptable": True,
        "finished_at": report.get("finished_at"),
        "summary": report.get("summary", ""),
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
        "scope_ref": "templates/btai-tool/scopes/secret_redact.json",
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
    parser = argparse.ArgumentParser(description="Fixed-pattern secret redaction.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", default=None, help="Path to leak.txt")
    parser.add_argument(
        "--output-dir",
        default=None,
        help="Directory for redacted.txt and redact_report.json",
    )
    parser.add_argument(
        "--language",
        default=None,
        help="Reserved for report localization; unused in oracle build gate",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.input:
        parser.error("--input is required unless --sample-build")

    input_path = Path(args.input)
    output_dir = Path(args.output_dir) if args.output_dir else input_path.parent
    return run(input_path, output_dir)


if __name__ == "__main__":
    raise SystemExit(main())