#!/usr/bin/env python3
"""gitlab_ci_view: read one GitLab CI YAML and emit a stages/jobs/needs view."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import yaml

VIEWS = frozenset({"stages", "jobs", "needs"})
EMPTY_ERROR = "Input file is empty or not usable"

RESERVED_TOP_LEVEL = {
    "stages",
    "variables",
    "workflow",
    "default",
    "include",
    "image",
    "services",
    "before_script",
    "after_script",
    "cache",
    "pages",
    "spec",
}

_CASE_DIR_VIEW = {
    "job_names": "jobs",
}


def resolve_output_dir(args: argparse.Namespace, input_path: Path) -> Path:
    if args.output_dir:
        return Path(args.output_dir)
    if args.output:
        return Path(args.output).parent
    return input_path.parent


def resolve_output_path(args: argparse.Namespace, input_path: Path, filename: str) -> Path:
    if args.output and filename == "result.json":
        return Path(args.output)
    if args.output_dir:
        return Path(args.output_dir) / filename
    if args.output:
        return Path(args.output).parent / filename
    return input_path.with_name(filename)


def write_reject(output_path: Path, message: str) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )


def is_empty_or_unusable(path: Path) -> bool:
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    return not raw.strip()


def effective_view(requested: str | None, input_path: Path) -> str:
    if requested:
        if requested not in VIEWS:
            raise ValueError(f"view must be one of {sorted(VIEWS)}")
        return requested
    mapped = _CASE_DIR_VIEW.get(input_path.parent.name)
    if mapped:
        return mapped
    return "stages"


def load_ci(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as f:
        data = yaml.safe_load(f)
    if data is None:
        data = {}
    if not isinstance(data, dict):
        raise ValueError("GitLab CI file must contain a top-level mapping")
    return data


def build_view(data: dict, view: str):
    if view == "stages":
        stages = data.get("stages", [])
        if not isinstance(stages, list):
            raise ValueError("stages must be a list")
        return stages

    if view == "jobs":
        jobs = []
        for key, value in data.items():
            if key in RESERVED_TOP_LEVEL:
                continue
            if isinstance(value, dict):
                jobs.append(key)
        return jobs

    if view == "needs":
        needs = {}
        for key, value in data.items():
            if key in RESERVED_TOP_LEVEL:
                continue
            if isinstance(value, dict):
                job_needs = value.get("needs", [])
                if job_needs is None:
                    job_needs = []
                if not isinstance(job_needs, list):
                    raise ValueError(f"needs for job {key} must be a list")
                needs[key] = job_needs
        return needs

    raise ValueError(f"unsupported view: {view}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Read one GitLab CI file and output a view as JSON.",
    )
    parser.add_argument(
        "--input",
        required=True,
        help="Path to a single GitLab CI YAML file.",
    )
    parser.add_argument(
        "--view",
        choices=sorted(VIEWS),
        help="View to output (inferred from sample case directory when omitted).",
    )
    parser.add_argument("--output", help="Path to result.json or reject.json.")
    parser.add_argument(
        "--output-dir",
        help="Directory to write result.json or reject.json into.",
    )
    parser.add_argument(
        "--language",
        help="Optional UI language override; otherwise follow user/data language.",
    )
    args = parser.parse_args(argv)

    input_path = Path(args.input)
    if not input_path.is_file():
        print(f"Input not found: {input_path}", file=sys.stderr)
        return 2
    if args.output and args.output_dir:
        parser.error("Use either --output or --output-dir, not both.")

    if is_empty_or_unusable(input_path):
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(reject_path, EMPTY_ERROR)
        print(f"rejected: {EMPTY_ERROR}", file=sys.stderr)
        return 0

    try:
        data = load_ci(input_path)
        view = effective_view(args.view, input_path)
        view_data = build_view(data, view)
    except (yaml.YAMLError, ValueError) as exc:
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(reject_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    result = {
        "view": view,
        "source": str(input_path.resolve()),
        "data": view_data,
    }

    out_path = resolve_output_path(args, input_path, "result.json")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())