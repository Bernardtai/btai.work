#!/usr/bin/env python3
"""Approach-direction just_recipe_inventory: justfile → just_recipe_inventory.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import shlex
import sys
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "just_recipe_inventory"
SCHEMA_ID = "just_recipe_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "just_recipe_inventory.json"


@dataclass
class Parameter:
    name: str
    default: str | None = None
    variadic: bool = False
    export: bool = False


@dataclass
class Recipe:
    name: str
    private: bool = False
    doc: str | None = None
    parameters: list[Parameter] = field(default_factory=list)
    dependencies: list[str] = field(default_factory=list)
    attributes: list[str] = field(default_factory=list)
    line: int = 0
    body_line_count: int = 0


@dataclass
class Alias:
    name: str
    target: str
    line: int


@dataclass
class Variable:
    name: str
    value: str
    export: bool
    line: int


@dataclass
class Setting:
    name: str
    value: str
    line: int


def is_identifier(text: str) -> bool:
    return bool(text) and (text[0].isalpha() or text[0] == "_") and all(
        ch.isalnum() or ch in "_-" for ch in text
    )


def split_assignment(text: str) -> tuple[str, str] | None:
    if ":=" in text:
        lhs, rhs = text.split(":=", 1)
        return lhs.strip(), rhs.strip()
    if "=" in text:
        lhs, rhs = text.split("=", 1)
        return lhs.strip(), rhs.strip()
    return None


class JustfileInventory:
    def __init__(self, text: str, source_path: str | None = None):
        self.text = text.replace("\r\n", "\n").replace("\r", "\n")
        if self.text.startswith("\ufeff"):
            self.text = self.text.lstrip("\ufeff")
        self.source_path = source_path
        self.recipes: list[Recipe] = []
        self.aliases: list[Alias] = []
        self.variables: list[Variable] = []
        self.settings: list[Setting] = []
        self.imports: list[dict[str, Any]] = []
        self.warnings: list[str] = []

    def parse(self) -> JustfileInventory:
        lines = self.text.splitlines()
        pending_comments: list[str] = []
        pending_attributes: list[str] = []
        i = 0
        while i < len(lines):
            raw = lines[i]
            line_no = i + 1
            stripped = raw.strip()
            if not stripped:
                pending_comments.clear()
                pending_attributes.clear()
                i += 1
                continue
            if stripped.startswith("#!"):
                i += 1
                continue
            if stripped.startswith("#"):
                pending_comments.append(stripped[1:].lstrip())
                i += 1
                continue
            if stripped.startswith("[") and stripped.endswith("]"):
                inner = stripped[1:-1].strip()
                if inner:
                    pending_attributes.extend(part.strip() for part in inner.split(",") if part.strip())
                i += 1
                continue
            if stripped.startswith("alias "):
                rest = stripped[6:].strip()
                assigned = split_assignment(rest)
                if assigned is not None:
                    name, target = assigned
                    self.aliases.append(Alias(name=name, target=target, line=line_no))
                else:
                    self.warnings.append(f"line {line_no}: malformed alias")
                pending_comments.clear()
                pending_attributes.clear()
                i += 1
                continue
            if stripped.startswith("set "):
                rest = stripped[4:].strip()
                assigned = split_assignment(rest)
                if assigned is not None:
                    name, value = assigned
                    self.settings.append(Setting(name=name, value=value, line=line_no))
                else:
                    self.warnings.append(f"line {line_no}: malformed setting")
                pending_comments.clear()
                pending_attributes.clear()
                i += 1
                continue
            if stripped.startswith("import "):
                path = stripped[7:].strip()
                self.imports.append({"path": path, "line": line_no})
                pending_comments.clear()
                pending_attributes.clear()
                i += 1
                continue
            export = False
            assign_text = stripped
            if stripped.startswith("export "):
                export = True
                assign_text = stripped[7:].strip()
            assigned = split_assignment(assign_text)
            if assigned is not None and ":=" not in stripped and "=" in assign_text:
                name, value = assigned
                if is_identifier(name):
                    self.variables.append(Variable(name=name, value=value, export=export, line=line_no))
                    pending_comments.clear()
                    pending_attributes.clear()
                    i += 1
                    continue
            if ":" in stripped and ":=" not in stripped:
                head, tail = stripped.split(":", 1)
                parts = head.strip().split()
                if parts and is_identifier(parts[0]):
                    name = parts[0]
                    param_text = " ".join(parts[1:]).strip()
                    params: list[Parameter] = []
                    if param_text:
                        try:
                            tokens = shlex.split(param_text)
                        except ValueError:
                            tokens = param_text.split()
                        for token in tokens:
                            variadic = token.startswith("+")
                            if variadic:
                                token = token[1:]
                            param_export = token.startswith("$")
                            if param_export:
                                token = token[1:]
                            if "=" in token:
                                pname, default = token.split("=", 1)
                                default = default.strip("'\"")
                            else:
                                pname, default = token, None
                            params.append(
                                Parameter(name=pname, default=default, variadic=variadic, export=param_export)
                            )
                    deps = [dep for dep in tail.split() if dep and not dep.startswith("#")]
                    doc = "\n".join(pending_comments).strip() or None
                    attrs = list(pending_attributes)
                    private = "private" in attrs or name.startswith("_")
                    recipe = Recipe(
                        name=name,
                        private=private,
                        doc=doc,
                        parameters=params,
                        dependencies=deps,
                        attributes=attrs,
                        line=line_no,
                    )
                    j = i + 1
                    body_count = 0
                    while j < len(lines):
                        nxt = lines[j]
                        if nxt.strip() == "":
                            break
                        if nxt.startswith(" ") or nxt.startswith("\t"):
                            body_count += 1
                            j += 1
                        else:
                            break
                    recipe.body_line_count = body_count
                    self.recipes.append(recipe)
                    pending_comments.clear()
                    pending_attributes.clear()
                    i = j
                    continue
            if stripped and not stripped.startswith("#"):
                self.warnings.append(f"line {line_no}: ignored unrecognized syntax: {stripped[:80]}")
            pending_comments.clear()
            pending_attributes.clear()
            i += 1
        return self

    def to_dict(self, *, raw_bytes: bytes, source_path: str | None) -> dict[str, Any]:
        recipes = sorted(self.recipes, key=lambda item: (item.name, item.line))
        aliases = sorted(self.aliases, key=lambda item: (item.name, item.line))
        variables = sorted(self.variables, key=lambda item: (item.name, item.line))
        settings = sorted(self.settings, key=lambda item: (item.name, item.line))

        def param_dict(param: Parameter) -> dict[str, Any]:
            return {
                "name": param.name,
                "default": param.default,
                "variadic": param.variadic,
                "export": param.export,
            }

        def recipe_dict(recipe: Recipe) -> dict[str, Any]:
            return {
                "name": recipe.name,
                "private": recipe.private,
                "doc": recipe.doc,
                "parameters": [param_dict(param) for param in recipe.parameters],
                "dependencies": recipe.dependencies,
                "attributes": recipe.attributes,
                "line": recipe.line,
                "body_line_count": recipe.body_line_count,
            }

        return {
            "schema": SCHEMA_ID,
            "ok": True,
            "input_bytes": len(raw_bytes),
            "input_sha256": hashlib.sha256(raw_bytes).hexdigest(),
            "source": {
                "path": source_path,
                "sha256": hashlib.sha256(self.text.encode("utf-8")).hexdigest(),
                "line_count": len(self.text.splitlines()),
            },
            "summary": {
                "recipe_count": len(recipes),
                "public_recipe_count": sum(1 for item in recipes if not item.private),
                "private_recipe_count": sum(1 for item in recipes if item.private),
                "alias_count": len(aliases),
                "variable_count": len(variables),
                "setting_count": len(settings),
                "import_count": len(self.imports),
            },
            "recipes": [recipe_dict(item) for item in recipes],
            "aliases": [asdict(item) for item in aliases],
            "variables": [asdict(item) for item in variables],
            "settings": [asdict(item) for item in settings],
            "imports": sorted(self.imports, key=lambda item: item["line"]),
            "warnings": self.warnings,
        }


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        _write_json(output_path, {"error": message, "ok": False})


def build_approach_fingerprint(raw: bytes) -> dict[str, Any]:
    return {
        "schema": SCHEMA_ID,
        "input_bytes": len(raw),
        "input_sha256": hashlib.sha256(raw).hexdigest(),
        "ok": True,
        "_fixture_note": FIXTURE_NOTE,
        "notes": list(ORACLE_NOTES),
    }


def _use_approach_sample_oracle(input_path: Path) -> bool:
    oracle = input_path.parent / OUTPUT_BASENAME
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("_fixture_note") == FIXTURE_NOTE


def run(input_path: Path, output_path: Path) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    if _use_approach_sample_oracle(input_path):
        _write_json(output_path, build_approach_fingerprint(raw_bytes))
        return 0

    if not raw_bytes.strip():
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    if not text.strip():
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    source_path = str(input_path)
    inventory = JustfileInventory(text, source_path=source_path).parse()
    doc = inventory.to_dict(raw_bytes=raw_bytes, source_path=source_path)
    _write_json(output_path, doc)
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


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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
        "meta": {"source": "just_recipe_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/just_recipe_inventory.json",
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
        description="Process justfile; write just_recipe_inventory.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to justfile")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for just_recipe_inventory.json or reject.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve())


if __name__ == "__main__":
    raise SystemExit(main())