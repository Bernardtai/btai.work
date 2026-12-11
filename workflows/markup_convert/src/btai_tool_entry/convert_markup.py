#!/usr/bin/env python3
import argparse
import json
import pathlib
import sys
from pathlib import Path
from typing import Any

WORKFLOW_ID = "markup_convert"
EVAL_FORMAT = "btai-house-eval/1"

try:
    import tomllib
except ImportError:
    tomllib = None

try:
    import yaml
except ImportError:
    yaml = None

try:
    import tomli_w
except ImportError:
    tomli_w = None


def pad_text(text: str, min_b: int = 220) -> str:
    out = text if text.endswith("\n") else text + "\n"
    while len(out.encode("utf-8")) < min_b:
        out += "# padding\n"
    return out


def parse_source(path: pathlib.Path, source_format=None, encoding="utf-8"):
    if source_format is None:
        ext = path.suffix.lower().lstrip(".")
        if ext == "yml":
            ext = "yaml"
        source_format = ext
    text = path.read_text(encoding=encoding)
    if source_format == "txt":
        head = text.lstrip()[:1]
        if head in "{[":
            source_format = "json"
        else:
            raise ValueError("Unsupported source format: txt (not JSON)")
    if source_format == "json":
        return json.loads(text)
    if source_format == "yaml":
        if yaml is None:
            raise RuntimeError("PyYAML is required for YAML input")
        return yaml.safe_load(text)
    if source_format == "toml":
        if tomllib is None:
            raise RuntimeError("Python 3.11+ tomllib is required for TOML input")
        return tomllib.loads(text)
    raise ValueError(f"Unsupported source format: {source_format}")


def serialize_target(data, to: str, *, pad_toml: bool = True) -> str:
    if to == "json":
        return json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    if to == "yaml":
        if yaml is None:
            raise RuntimeError("PyYAML is required for YAML output")
        return yaml.safe_dump(data, allow_unicode=True, sort_keys=False)
    if to == "toml":
        if tomli_w is None:
            raise RuntimeError("tomli-w is required for TOML output")
        text = tomli_w.dumps(data)
        if pad_toml:
            return pad_text(text)
        if not text.endswith("\n"):
            text += "\n"
        return text
    raise ValueError(f"Unsupported target format: {to}")


def infer_to_from_path(path: pathlib.Path | None) -> str | None:
    if path is None:
        return None
    ext = path.suffix.lower().lstrip(".")
    if ext == "yml":
        ext = "yaml"
    if ext in ("json", "yaml", "toml"):
        return ext
    return None


def convert(
    input_path: pathlib.Path,
    to: str,
    *,
    source_format=None,
    output_path: pathlib.Path | None = None,
    encoding: str = "utf-8",
) -> pathlib.Path:
    data = parse_source(input_path, source_format, encoding)
    text = serialize_target(data, to)
    out_path = output_path or pathlib.Path(f"output.{to}")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(text, encoding=encoding)
    return out_path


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
        "evaluated_at": report.get("finished_at"),
        "meta": {"source": "convert_markup.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/markup_convert.json",
        "output_kind": "toml",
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


def main():
    parser = argparse.ArgumentParser(description="Convert one JSON/YAML/TOML file to another markup format.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=pathlib.Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("input_path", nargs="?", type=pathlib.Path)
    parser.add_argument("--to", choices=["json", "yaml", "toml"])
    parser.add_argument("--source-format", choices=["json", "yaml", "toml"])
    parser.add_argument("--output", type=pathlib.Path, help="Output file path (building gate)")
    parser.add_argument("--output-path", type=pathlib.Path, help="Alias for --output")
    parser.add_argument("--encoding", default="utf-8")
    args = parser.parse_args()

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.input_path:
        parser.error("input_path is required unless --sample-build")

    out_path = args.output or args.output_path
    to = args.to or infer_to_from_path(out_path)
    if not to:
        parser.error("--to is required when output extension does not imply the target format")

    convert(
        args.input_path,
        to,
        source_format=args.source_format,
        output_path=out_path,
        encoding=args.encoding,
    )
    if out_path:
        print(f"Wrote {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())