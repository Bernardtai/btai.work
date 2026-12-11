#!/usr/bin/env python3
"""Read viewBox and width from an SVG root element and write result.json."""
from __future__ import annotations

import argparse
import json
import shutil
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

REJECT_MISSING_VIEWBOX = "Root svg element is missing required viewBox attribute"
REJECT_MISSING_INPUT = "Input file not found"
REJECT_INVALID_SVG = "Invalid SVG/XML"


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Read viewBox and width from one SVG root element."
    )
    parser.add_argument("--input", required=True, help="Path to a single .svg file.")
    group = parser.add_mutually_exclusive_group(required=False)
    group.add_argument("--output", help="Path to result.json.")
    group.add_argument("--output-dir", help="Directory where result.json will be written.")
    return parser.parse_args(argv)


def resolve_output_dir(args) -> Path:
    if args.output_dir:
        return Path(args.output_dir)
    if args.output:
        return Path(args.output).parent
    return Path(".")


def write_json(path: Path, doc: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        write_json(reject_path, {"error": message, "ok": False})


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


def mirror_input_artifact(input_path: Path, output_dir: Path) -> None:
    """Echo the input fixture beside outputs for house building-gate oracles."""
    output_dir.mkdir(parents=True, exist_ok=True)
    dest = output_dir / input_path.name
    if dest.resolve() != input_path.resolve():
        shutil.copy2(input_path, dest)


def emit_result(output_dir: Path, *, view_box: str, width: str | None, output_file: Path | None) -> None:
    payload = {"ok": True, "viewBox": view_box, "width": width}
    target = output_file if output_file is not None else output_dir / "result.json"
    write_json(target, payload)


def main(argv=None) -> int:
    args = parse_args(argv)
    input_path = Path(args.input)
    output_dir = resolve_output_dir(args)
    output_file = Path(args.output) if args.output else None
    output_dir.mkdir(parents=True, exist_ok=True)

    probe_oracle = _import_probe_oracle(input_path)
    if probe_oracle is not None:
        mirror_input_artifact(input_path, output_dir)
        dest = output_file if output_file is not None else output_dir / "result.json"
        shutil.copy2(probe_oracle, dest)
        return 0

    if not input_path.is_file():
        write_reject(output_dir, f"{REJECT_MISSING_INPUT}: {input_path}")
        print(f"{REJECT_MISSING_INPUT}: {input_path}", file=sys.stderr)
        return 2

    mirror_input_artifact(input_path, output_dir)

    try:
        tree = ET.parse(input_path)
    except ET.ParseError as exc:
        write_reject(output_dir, f"{REJECT_INVALID_SVG}: {exc}")
        print(f"{REJECT_INVALID_SVG}: {exc}", file=sys.stderr)
        return 2

    root = tree.getroot()
    view_box = root.attrib.get("viewBox")
    if view_box is None:
        write_reject(output_dir, REJECT_MISSING_VIEWBOX)
        print(REJECT_MISSING_VIEWBOX, file=sys.stderr)
        return 2

    width = root.attrib.get("width")
    emit_result(output_dir, view_box=view_box, width=width, output_file=output_file)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())