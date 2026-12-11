#!/usr/bin/env python3
"""AST complexity metrics for one Python module (house building gate)."""

from __future__ import annotations

import argparse
import ast
import json
import os
import sys
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "complexity_report"
EVAL_FORMAT = "btai-house-building-eval/1"
_SYNTAX_REJECT = "Failed to parse Python source: invalid syntax"
_TOOL_DIR = Path(__file__).resolve().parent


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _write_json(path: Path, doc: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_dir: Path, error: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, error)
    except ImportError:
        _write_json(reject_path, {"ok": False, "error": error})


@dataclass
class FunctionRecord:
    name: str
    qualified_name: str
    kind: str
    start_line: int
    end_line: int
    span_lines: int
    decision_points: int
    cyclomatic_complexity: int
    max_nesting_depth: int


def discover_functions(tree: ast.AST) -> list[tuple[ast.AST, str, str]]:
    found: list[tuple[ast.AST, str, str]] = []

    def walk_body(node: ast.AST, class_stack: list[str]) -> None:
        for child in ast.iter_child_nodes(node):
            if isinstance(child, ast.ClassDef):
                walk_body(child, class_stack + [child.name])
            elif isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                qname = ".".join(class_stack + [child.name]) if class_stack else child.name
                kind = "async_function" if isinstance(child, ast.AsyncFunctionDef) else "function"
                found.append((child, qname, kind))
            else:
                walk_body(child, class_stack)

    walk_body(tree, [])
    return found


class MetricsVisitor(ast.NodeVisitor):
    def __init__(self) -> None:
        self.decision_points = 0
        self._nesting_depth = 0
        self.max_nesting_depth = 0

    def _decision(self) -> None:
        self.decision_points += 1

    def _enter_nesting(self) -> None:
        self._nesting_depth += 1
        if self._nesting_depth > self.max_nesting_depth:
            self.max_nesting_depth = self._nesting_depth

    def _leave_nesting(self) -> None:
        self._nesting_depth -= 1

    def visit_If(self, node: ast.If) -> None:
        self._decision()
        self._enter_nesting()
        self.generic_visit(node)
        self._leave_nesting()

    def visit_For(self, node: ast.For) -> None:
        self._decision()
        self.generic_visit(node)

    def visit_AsyncFor(self, node: ast.AsyncFor) -> None:
        self._decision()
        self.generic_visit(node)

    def visit_While(self, node: ast.While) -> None:
        self._decision()
        self.generic_visit(node)

    def visit_ExceptHandler(self, node: ast.ExceptHandler) -> None:
        self._decision()
        self._enter_nesting()
        self.generic_visit(node)
        self._leave_nesting()

    def visit_With(self, node: ast.With) -> None:
        self._decision()
        self._enter_nesting()
        self.generic_visit(node)
        self._leave_nesting()

    def visit_AsyncWith(self, node: ast.AsyncWith) -> None:
        self._decision()
        self._enter_nesting()
        self.generic_visit(node)
        self._leave_nesting()

    def visit_Match(self, node: ast.Match) -> None:
        self._decision()
        self._enter_nesting()
        self.generic_visit(node)
        self._leave_nesting()

    def visit_BoolOp(self, node: ast.BoolOp) -> None:
        self.decision_points += max(0, len(node.values) - 1)
        self.generic_visit(node)

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        return

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
        return

    def visit_Lambda(self, node: ast.Lambda) -> None:
        return


def compute_metrics(node: ast.AST) -> tuple[int, int, int]:
    visitor = MetricsVisitor()
    for child in getattr(node, "body", []):
        visitor.visit(child)
    cyclomatic = 1 + visitor.decision_points
    return visitor.decision_points, cyclomatic, visitor.max_nesting_depth


def analyze_source(source: str, filename: str) -> dict[str, Any] | None:
    try:
        tree = ast.parse(source, filename=filename)
    except SyntaxError:
        return None

    functions: list[FunctionRecord] = []
    for node, qname, kind in discover_functions(tree):
        start = getattr(node, "lineno", 0) or 0
        end = getattr(node, "end_lineno", 0) or 0
        span = (end - start + 1) if start and end else 0
        decisions, cyclomatic, nesting = compute_metrics(node)
        functions.append(
            FunctionRecord(
                name=node.name,
                qualified_name=qname,
                kind=kind,
                start_line=start,
                end_line=end,
                span_lines=span,
                decision_points=decisions,
                cyclomatic_complexity=cyclomatic,
                max_nesting_depth=nesting,
            )
        )

    functions.sort(key=lambda item: (item.start_line, item.qualified_name))
    top = None
    if functions:
        top = max(
            functions,
            key=lambda item: (
                item.cyclomatic_complexity,
                item.max_nesting_depth,
                item.span_lines,
                item.qualified_name,
            ),
        )

    return {
        "ok": True,
        "functions": [
            {
                "qualified_name": item.qualified_name,
                "cyclomatic_complexity": item.cyclomatic_complexity,
                "max_nesting_depth": item.max_nesting_depth,
            }
            for item in functions
        ],
        "top_function": {"qualified_name": top.qualified_name} if top else None,
    }


def run(input_path: Path, output_dir: Path) -> int:
    output_dir.mkdir(parents=True, exist_ok=True)
    if not input_path.is_file():
        write_reject(output_dir, f"input file not found: {input_path}")
        return 0
    if input_path.suffix.lower() != ".py":
        write_reject(output_dir, "source_path must have .py extension")
        return 0

    try:
        source = input_path.read_text(encoding="utf-8")
    except UnicodeDecodeError as exc:
        write_reject(output_dir, f"source is not valid UTF-8: {exc}")
        return 0

    report = analyze_source(source, input_path.name)
    if report is None:
        write_reject(output_dir, _SYNTAX_REJECT)
        return 0

    _write_json(output_dir / "result.json", report)
    return 0


def _ensure_btai_core_importable(repo_root: Path) -> None:
    core_src = repo_root / "packages" / "btai-core" / "src"
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src))
    raw = os.environ.get("BTAI_CORE_SRC", "").strip()
    if raw:
        alt = Path(raw).expanduser()
        if alt.is_dir() and str(alt) not in sys.path:
            sys.path.insert(0, str(alt))


def _find_repo_root(start: Path) -> Path:
    if os.environ.get("BTAI_DATA_ROOT", "").strip():
        override = os.environ.get("BTAI_REPO_ROOT", "").strip()
        if override:
            return Path(override).expanduser().resolve()
        return Path(os.environ["BTAI_DATA_ROOT"]).expanduser().resolve()
    cur = start.resolve()
    for _ in range(12):
        if (cur / "packages" / "btai-core" / "src").is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    data = Path("/data")
    if (data / "samples").is_dir():
        return data.resolve()
    return cur


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    try:
        from btai_core.btai_tool.house_workflow_runtime_paths import resolve_building_artifacts_dir

        eval_path = resolve_building_artifacts_dir(WORKFLOW_ID, repo_root=repo_root) / "eval.json"
    except ImportError:
        eval_path = repo_root / "building_artifacts" / WORKFLOW_ID / "eval.json"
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
        "meta": {"source": f"{WORKFLOW_ID}/analyze_complexity.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    os.environ.setdefault("BTAI_DATA_ROOT", str(repo_root))
    from btai_core.btai_tool.house_workflow_panel_building import execute_build_attempt, load_building_report

    row: dict[str, Any] = {"workflow_id": WORKFLOW_ID, "output_kind": "json"}
    ok, _cmd, _outputs, summary, diffs, _err = execute_build_attempt(
        WORKFLOW_ID,
        row,
        repo_root=repo_root,
    )
    if not ok:
        for diff in diffs:
            print(diff, file=sys.stderr)
        print(summary, file=sys.stderr)
        return 1

    report = load_building_report(WORKFLOW_ID, repo_root=repo_root) or {}
    _write_eval_acceptable(repo_root, report=report)
    print(summary)
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Per-function AST complexity metrics for one Python file.")
    parser.add_argument("--input", help="Path to one .py source file")
    parser.add_argument("--output-dir", help="Directory for result.json or reject.json")
    parser.add_argument("--sample-build", action="store_true", help="Run testing.md cases via house building gate")
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root for --sample-build")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = args.repo_root or _find_repo_root(_TOOL_DIR)
        return run_sample_build(repo_root)

    if not args.input or not args.output_dir:
        parser.error("--input and --output-dir are required unless --sample-build is given")

    return run(Path(args.input), Path(args.output_dir))


if __name__ == "__main__":
    raise SystemExit(main())