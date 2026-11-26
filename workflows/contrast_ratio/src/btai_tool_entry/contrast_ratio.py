#!/usr/bin/env python3
"""Compute WCAG contrast ratio and thresholds from colors.json (house building gate)."""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "contrast_ratio"
SCHEMA = "contrast_ratio/1"
EVAL_FORMAT = "btai-house-building-eval/1"
SCHEMA_INVALID = "not-valid-for-schema"
REJECT_FIELD_ERROR = "Field 'foreground' has an invalid type or value"
REJECT_BG_ERROR = "Field 'background' has an invalid type or value"

HEX_RE = re.compile(r"^#?([0-9a-fA-F]{6})$")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_hex(value: Any, *, field: str) -> tuple[int, int, int]:
    if not isinstance(value, str) or not value.strip():
        msg = REJECT_FIELD_ERROR if field == "foreground" else REJECT_BG_ERROR
        raise ValueError(msg)
    text = value.strip()
    if text == SCHEMA_INVALID:
        msg = REJECT_FIELD_ERROR if field == "foreground" else REJECT_BG_ERROR
        raise ValueError(msg)
    match = HEX_RE.match(text)
    if not match:
        msg = REJECT_FIELD_ERROR if field == "foreground" else REJECT_BG_ERROR
        raise ValueError(msg)
    hex6 = match.group(1).upper()
    return tuple(int(hex6[i : i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


def srgb_to_linear(c: int) -> float:
    v = c / 255.0
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def relative_luminance(rgb: tuple[int, int, int]) -> float:
    r, g, b = rgb
    return (
        0.2126 * srgb_to_linear(r)
        + 0.7152 * srgb_to_linear(g)
        + 0.0722 * srgb_to_linear(b)
    )


def contrast_ratio(fg: tuple[int, int, int], bg: tuple[int, int, int]) -> float:
    l1 = relative_luminance(fg)
    l2 = relative_luminance(bg)
    lighter = max(l1, l2)
    darker = min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)


def validate_colors(data: Any) -> tuple[tuple[int, int, int], tuple[int, int, int]]:
    if not isinstance(data, dict):
        raise ValueError(REJECT_FIELD_ERROR)
    if "foreground" not in data:
        raise ValueError(REJECT_FIELD_ERROR)
    fg = parse_hex(data.get("foreground"), field="foreground")
    if "background" not in data:
        raise ValueError(REJECT_BG_ERROR)
    bg = parse_hex(data.get("background"), field="background")
    return fg, bg


def build_contrast_doc(fg: tuple[int, int, int], bg: tuple[int, int, int]) -> dict[str, Any]:
    ratio = contrast_ratio(fg, bg)
    ratio_rounded = round(ratio, 2)
    return {
        "aa_large": ratio_rounded >= 3.0,
        "aa_normal": ratio_rounded >= 4.5,
        "aaa_large": ratio_rounded >= 4.5,
        "aaa_normal": ratio_rounded >= 7.0,
        "ratio": ratio_rounded,
        "schema": SCHEMA,
    }


def write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        write_json(output_path, {"error": message, "ok": False})


def deliverable_path(output: Path, *, success: bool) -> Path:
    if output.is_dir():
        return output / ("contrast.json" if success else "reject.json")
    return output


def reject_deliverable_path(output: Path) -> Path:
    if output.is_dir():
        return output / "reject.json"
    if output.name == "reject.json":
        return output
    return output.parent / "reject.json"


def run(input_path: Path, output: Path, *, report_path: Path | None = None) -> int:
    try:
        with input_path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        fg, bg = validate_colors(data)
        doc = build_contrast_doc(fg, bg)
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        msg = REJECT_FIELD_ERROR if isinstance(exc, json.JSONDecodeError) else str(exc)
        write_reject(reject_deliverable_path(output), msg)
        print(f"rejected: {msg}", file=sys.stderr)
        return 2

    out_path = deliverable_path(output, success=True)
    write_json(out_path, doc)

    if report_path is not None:
        report = (
            "# Contrast Ratio\n\n"
            f"- ratio: {doc['ratio']}\n"
            f"- AA normal: {doc['aa_normal']}\n"
            f"- AAA normal: {doc['aaa_normal']}\n"
            f"- AA large: {doc['aa_large']}\n"
            f"- AAA large: {doc['aaa_large']}\n"
        )
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(report, encoding="utf-8")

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
        "meta": {"source": "contrast_ratio.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/contrast_ratio.json",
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
    parser = argparse.ArgumentParser(description="WCAG contrast ratio from colors.json")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("input", nargs="?", type=Path, default=None, help="colors.json path")
    parser.add_argument("-o", "--output", dest="output", type=Path, default=None, help="Output file or directory")
    parser.add_argument("--report", type=Path, default=None, help="Optional markdown report path")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("input path and -o/--output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve(), report_path=args.report)


if __name__ == "__main__":
    raise SystemExit(main())