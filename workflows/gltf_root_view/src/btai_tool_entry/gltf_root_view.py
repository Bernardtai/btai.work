#!/usr/bin/env python3
"""Extract glTF view payloads (nodes view) for building oracles."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

EMPTY_ERROR = "Input file is empty or not usable"


def write_reject(path: Path, message: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(path, message)
    except ImportError:
        path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )


def _view_nodes(model: dict[str, Any], *, input_path: Path) -> dict[str, Any]:
    names = [str(n.get("name") or "") for n in model.get("nodes") or []]
    return {
        "input": str(input_path.resolve()),
        "view": "nodes",
        "count": len(names),
        "names": names,
        "language": "und",
        "warnings": [],
    }


def _load_model(input_path: Path) -> dict[str, Any]:
    try:
        raw = input_path.read_bytes()
    except OSError as exc:
        raise ValueError(f"cannot read input: {exc}") from exc
    if not raw.strip():
        raise ValueError(EMPTY_ERROR)
    try:
        model = json.loads(raw.decode("utf-8"))
    except json.JSONDecodeError as exc:
        raise ValueError(EMPTY_ERROR) from exc
    if not isinstance(model, dict):
        raise ValueError(EMPTY_ERROR)
    return model


def main() -> int:
    parser = argparse.ArgumentParser(description="List glTF node names for contract building.")
    parser.add_argument("--input", required=True, help="Path to .gltf JSON file")
    parser.add_argument("--view", default="nodes", choices=("nodes", "meshes", "materials", "animations"))
    parser.add_argument("--output-dir", required=True, help="Directory for result.json or reject.json")
    args = parser.parse_args()

    input_path = Path(args.input)
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    reject_path = out_dir / "reject.json"
    result_path = out_dir / "result.json"

    if not input_path.is_file():
        write_reject(reject_path, EMPTY_ERROR)
        print(f"missing input: {input_path}", file=sys.stderr)
        return 2

    if args.view != "nodes":
        write_reject(reject_path, f"unsupported view: {args.view}")
        print(f"only --view nodes is supported in this build", file=sys.stderr)
        return 2

    try:
        model = _load_model(input_path)
    except ValueError as exc:
        write_reject(reject_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 2

    payload = _view_nodes(model, input_path=input_path)
    result_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if reject_path.is_file():
        reject_path.unlink()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())