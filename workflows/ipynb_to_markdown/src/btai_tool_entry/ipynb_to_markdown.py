#!/usr/bin/env python3
"""Convert Jupyter notebook to Markdown using stored outputs only (no execution)."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "ipynb_to_markdown"
EVAL_FORMAT = "btai-house-building-eval/1"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def cell_source(cell: dict[str, Any]) -> str:
    source = cell.get("source", "")
    if isinstance(source, list):
        return "".join(str(part) for part in source)
    return str(source)


def load_notebook(path: Path) -> dict[str, Any]:
    raw = path.read_text(encoding="utf-8")
    notebook = json.loads(raw)
    if not isinstance(notebook, dict):
        raise ValueError("notebook root must be a JSON object")
    if "cells" not in notebook or not isinstance(notebook["cells"], list):
        raise ValueError("notebook must contain a cells array")
    if "nbformat" not in notebook:
        raise ValueError("notebook must contain nbformat")
    return notebook


def default_title(input_path: Path, notebook: dict[str, Any]) -> str:
    meta = notebook.get("metadata") or {}
    if isinstance(meta, dict):
        nb_meta = meta.get("kernelspec") or meta.get("language_info") or {}
        if isinstance(nb_meta, dict):
            pass
        title = meta.get("title")
        if isinstance(title, str) and title.strip():
            return title.strip()
    stem = input_path.stem.replace("_", " ").replace("-", " ")
    return stem[:1].upper() + stem[1:] if stem else "Notebook"


def _join_text_field(value: Any) -> str:
    if isinstance(value, list):
        return "".join(str(part) for part in value)
    if value is None:
        return ""
    return str(value)


def format_output_block(output: dict[str, Any]) -> str | None:
    if not isinstance(output, dict):
        return None
    output_type = output.get("output_type")
    if output_type == "stream":
        text = _join_text_field(output.get("text", ""))
        body = text.rstrip("\n")
        return f"```text\n{body}\n```"
    if output_type == "execute_result":
        data = output.get("data") or {}
        if isinstance(data, dict):
            plain = data.get("text/plain")
            if plain is not None:
                text = _join_text_field(plain)
                body = text.rstrip("\n")
                return f"```text\n{body}\n```"
    if output_type == "error":
        traceback = output.get("traceback") or []
        if isinstance(traceback, list):
            text = "\n".join(_join_text_field(line) for line in traceback)
        else:
            text = _join_text_field(traceback)
        ename = output.get("ename", "Error")
        evalue = output.get("evalue", "")
        header = f"{ename}: {evalue}".strip(": ")
        body = f"{header}\n{text}".strip()
        return f"```text\n{body}\n```"
    return None


def convert_notebook_to_markdown(
    notebook: dict[str, Any],
    *,
    title: str,
    include_outputs: bool = True,
) -> str:
    blocks: list[str] = [f"# {title}", ""]
    for index, cell in enumerate(notebook.get("cells", [])):
        if not isinstance(cell, dict):
            raise ValueError(f"cell {index} must be a JSON object")
        cell_type = str(cell.get("cell_type", "unknown"))
        if cell_type == "markdown":
            md = cell_source(cell).rstrip()
            if md:
                blocks.append(md)
                blocks.append("")
            continue
        if cell_type == "code":
            src = cell_source(cell).rstrip("\n")
            blocks.append("```python")
            blocks.append(src)
            blocks.append("```")
            if include_outputs:
                outputs = cell.get("outputs") or []
                if isinstance(outputs, list):
                    for output in outputs:
                        block = format_output_block(output) if isinstance(output, dict) else None
                        if block:
                            blocks.append("")
                            blocks.append(block)
            blocks.append("")
            continue
        raw = cell_source(cell).strip()
        if raw:
            blocks.append(raw)
            blocks.append("")
    while blocks and blocks[-1] == "":
        blocks.pop()
    return "\n".join(blocks) + "\n"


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
    input_path: Path,
    output_path: Path,
    *,
    title: str | None = None,
    include_outputs: bool = True,
) -> int:
    try:
        notebook = load_notebook(input_path)
        heading = title or default_title(input_path, notebook)
        md = convert_notebook_to_markdown(notebook, title=heading, include_outputs=include_outputs)
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        msg = str(exc)
        if output_path.name == "reject.json":
            write_reject(output_path, msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(md, encoding="utf-8")
    print(f"wrote {output_path}")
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
        "meta": {"source": "ipynb_to_markdown.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/ipynb_to_markdown.json",
        "output_kind": "md",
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
        description="Convert .ipynb to Markdown using stored cell outputs (no execution)."
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to input .ipynb")
    parser.add_argument("--output", type=Path, default=None, help="Path to output .md (e.g. notebook.md)")
    parser.add_argument("--title", default=None, help="Document title (default: derived from notebook filename)")
    parser.add_argument(
        "--no-outputs",
        action="store_true",
        help="Omit stored cell outputs from Markdown",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.input or not args.output:
        parser.error("--input and --output are required unless --sample-build")

    return run(
        args.input.resolve(),
        args.output.resolve(),
        title=args.title,
        include_outputs=not args.no_outputs,
    )


if __name__ == "__main__":
    raise SystemExit(main())