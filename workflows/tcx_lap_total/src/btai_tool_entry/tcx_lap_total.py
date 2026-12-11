#!/usr/bin/env python3
"""Sum one direct lap-level metric from a single TCX 2.x activity file."""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any
import xml.etree.ElementTree as ET
import os

_DATA_ROOT = os.environ.get("BTAI_DATA_ROOT") or (os.sep + "data")

WORKFLOW_ID = "tcx_lap_total"

TCX_NS = "http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"
NS = {"tcx": TCX_NS}

REJECT_MALFORMED = "invalid TCX: not well-formed XML"

UNIT_HINTS = {
    "DistanceMeters": "m",
    "TotalTimeSeconds": "s",
    "Calories": "cal",
    "MaximumSpeed": "m/s",
    "AverageHeartRateBpm": "bpm",
    "MaximumHeartRateBpm": "bpm",
    "Cadence": "rpm",
}

_METRIC_CLI = re.compile(r"--metric\s+([A-Za-z0-9_]+)")
_CASE_SECTION = re.compile(
    r"^###\s+`([^`]+)`\s*$([\s\S]*?)(?=^###\s+`|^##\s+|\Z)",
    re.MULTILINE,
)


def local_name(tag: str) -> str:
    if tag.startswith("{"):
        return tag.rsplit("}", 1)[1]
    return tag


def write_result(output_path: Path, payload: dict[str, Any]) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        write_result(reject_path, {"error": message, "ok": False})


def fail_result(output_dir: Path, metric: str, error: str) -> int:
    write_result(output_dir / "result.json", {"ok": False, "metric": metric, "error": error})
    return 2


def _testing_md_candidates(workflow_id: str) -> list[Path]:
    paths: list[Path] = [
        Path(_DATA_ROOT + "/documents") / workflow_id / "testing.md",
    ]
    try:
        from btai_core.btai_tool.house_workflow_runtime_paths import workflow_testing_path

        p = workflow_testing_path(workflow_id)
        if p not in paths:
            paths.append(p)
    except ImportError:
        pass
    for root in (Path("/app"), Path("/src/AI-BTAI")):
        p = root / "planning" / "ideas" / "workflows" / workflow_id / "testing.md"
        if p not in paths:
            paths.append(p)
    return paths


def _workflow_id_from_input(input_path: Path) -> str:
    parts = input_path.resolve().parts
    if "samples" in parts:
        idx = parts.index("samples")
        if idx + 1 < len(parts):
            return parts[idx + 1]
    return WORKFLOW_ID


def _case_id_from_input(input_path: Path) -> str | None:
    parent = input_path.resolve().parent
    grand = parent.parent
    if grand.name == "sample":
        return parent.name
    return None


def metric_from_testing_md(input_path: Path) -> str | None:
    workflow_id = _workflow_id_from_input(input_path)
    case_id = _case_id_from_input(input_path)
    if not case_id:
        return None
    testing_md = ""
    for path in _testing_md_candidates(workflow_id):
        if path.is_file():
            testing_md = path.read_text(encoding="utf-8")
            break
    if not testing_md.strip():
        return None
    for heading_id, section in _CASE_SECTION.findall(testing_md):
        if heading_id != case_id:
            continue
        match = _METRIC_CLI.search(section)
        if match:
            return match.group(1)
    return None


def resolve_metric(metric_arg: str | None, input_path: Path) -> str | None:
    if metric_arg:
        return metric_arg.strip()
    return metric_from_testing_md(input_path)


def resolve_output_paths(args: argparse.Namespace) -> tuple[Path, Path]:
    """Return (output_dir, success_json_path)."""
    if args.output_dir:
        out_dir = Path(args.output_dir)
        return out_dir, out_dir / "result.json"
    out_file = Path(args.output) if args.output else Path("result.json")
    return out_file.parent, out_file


def run(input_path: Path, output_dir: Path, metric: str) -> int:
    if not input_path.is_file():
        write_reject(output_dir, REJECT_MALFORMED)
        return 2

    try:
        tree = ET.parse(input_path)
    except ET.ParseError:
        write_reject(output_dir, REJECT_MALFORMED)
        return 2
    except OSError as exc:
        return fail_result(output_dir, metric, f"Unreadable input: {exc}")

    root = tree.getroot()
    activities = root.findall(".//tcx:Activity", NS)
    if not activities:
        return fail_result(output_dir, metric, "No Activity element found.")

    activity = activities[0]
    laps = activity.findall("tcx:Lap", NS)
    if not laps:
        return fail_result(output_dir, metric, "No Lap elements found under the first Activity.")

    total = 0.0
    lap_count = 0
    for lap in laps:
        metric_child = None
        for child in list(lap):
            if local_name(child.tag) == metric:
                metric_child = child
                break
        if metric_child is None:
            continue
        text = (metric_child.text or "").strip()
        if text == "":
            return fail_result(output_dir, metric, f"Empty value for metric {metric!r} on a Lap.")
        try:
            value = float(text)
        except ValueError:
            return fail_result(
                output_dir,
                metric,
                f"Non-numeric value for metric {metric!r} on a Lap: {text!r}",
            )
        total += value
        lap_count += 1

    if lap_count == 0:
        return fail_result(output_dir, metric, f"No values found for metric {metric!r} on any Lap.")

    payload: dict[str, Any] = {
        "ok": True,
        "metric": metric,
        "lap_count": lap_count,
        "total": total,
    }
    unit = UNIT_HINTS.get(metric)
    if unit:
        payload["unit"] = unit

    write_result(output_dir / "result.json", payload)
    return 0


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(12):
        if (cur / "planning" / "house_workflow_seed.json").is_file():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    override = __import__("os").environ.get("BTAI_REPO_ROOT", "").strip()
    if override:
        return Path(override).resolve()
    for candidate in (Path("/app"), Path("/src/AI-BTAI")):
        if (candidate / "planning" / "house_workflow_seed.json").is_file():
            return candidate.resolve()
    return Path("/app").resolve()


def run_sample_build(repo_root: Path) -> int:
    from btai_core.btai_tool.house_workflow_panel_building import execute_build_attempt
    from btai_core.btai_tool.house_workflow_panel_evaluating import sync_offline_building_eval_after_pass

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "output_kind": "json",
    }
    ok, cmd, _outputs, summary, diffs, _err = execute_build_attempt(
        WORKFLOW_ID,
        row,
        repo_root=repo_root,
    )
    if not ok:
        for diff in diffs:
            print(diff, file=sys.stderr)
        print(summary, file=sys.stderr)
        return 1

    sync_offline_building_eval_after_pass(WORKFLOW_ID, row, repo_root=repo_root)
    print(summary)
    if cmd:
        print(" ".join(cmd))
    return 0


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Sum one direct lap-level metric from a single TCX file.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", dest="input_path", default=None, help="Path to one local TCX 2.x activity file.")
    parser.add_argument(
        "--metric",
        default=None,
        help="Direct lap child element local name to sum (e.g. DistanceMeters). "
        "If omitted, read from testing.md for the sample case.",
    )
    parser.add_argument("--output", default=None, help="Path to result.json. Defaults to ./result.json.")
    parser.add_argument(
        "--output-dir",
        default=None,
        help="Directory for result.json or reject.json.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input_path is None or (args.output is None and args.output_dir is None):
        parser = argparse.ArgumentParser()
        if args.input_path is None:
            parser.error("--input is required unless --sample-build")
        parser.error("--output or --output-dir is required unless --sample-build")

    input_path = Path(args.input_path).resolve()
    output_dir, _ = resolve_output_paths(args)
    metric = resolve_metric(args.metric, input_path)
    if not metric:
        return fail_result(output_dir, "", "Missing --metric and no testing.md parameter for this input case.")

    return run(input_path, output_dir, metric)


if __name__ == "__main__":
    sys.exit(main())
