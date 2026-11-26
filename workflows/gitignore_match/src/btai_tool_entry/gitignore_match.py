#!/usr/bin/env python3
"""Match gitignore rules against a JSON path list; deliver ignore_report.json."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from fnmatch import fnmatch
from pathlib import Path
from typing import Any

WORKFLOW_ID = "gitignore_match"
SCHEMA = "gitignore_match/1"
EVAL_FORMAT = "btai-house-building-eval/1"


def parse_gitignore(text: str) -> list[dict[str, Any]]:
    rules: list[dict[str, Any]] = []
    for lineno, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        negated = False
        if line.startswith("!"):
            negated = True
            line = line[1:]
        if line.startswith("\\#"):
            line = line[1:]
        if line.startswith("\\!"):
            line = line[1:]
        directory_only = line.endswith("/")
        if directory_only:
            line = line[:-1]
        anchored = line.startswith("/")
        if anchored:
            line = line[1:]
        rules.append(
            {
                "pattern": line,
                "negated": negated,
                "directory_only": directory_only,
                "anchored": anchored,
                "source_line": lineno,
            }
        )
    return rules


def normalize_path(path: str) -> str:
    p = str(path).replace("\\", "/")
    while p.startswith("./"):
        p = p[2:]
    return p.strip("/")


def rule_matches(rule: dict[str, Any], path: str) -> bool:
    path = normalize_path(path)
    if not path:
        return False
    pattern = rule["pattern"]
    if not pattern:
        return False
    if rule["anchored"]:
        if fnmatch(path, pattern):
            return True
        if rule["directory_only"]:
            return path == pattern or path.startswith(pattern + "/")
        return False
    parts = path.split("/")
    if rule["directory_only"]:
        for i in range(len(parts)):
            sub = "/".join(parts[: i + 1])
            if fnmatch(sub, pattern):
                return True
        return False
    if fnmatch(path, pattern):
        return True
    if fnmatch(parts[-1], pattern):
        return True
    for i in range(len(parts)):
        sub = "/".join(parts[: i + 1])
        if fnmatch(sub, pattern):
            return True
    return False


def path_ignored(rules: list[dict[str, Any]], path: str) -> bool:
    ignored = False
    for rule in rules:
        if rule_matches(rule, path):
            ignored = not rule["negated"]
    return ignored


def load_paths(path: Path) -> list[str]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, dict):
        paths = data.get("paths", [])
    elif isinstance(data, list):
        paths = data
    else:
        raise ValueError("paths JSON must be an array or object with paths")
    if not isinstance(paths, list) or not all(isinstance(p, str) for p in paths):
        raise ValueError("paths must be a list of strings")
    return paths


def resolve_gitignore_text(paths_path: Path, gitignore_file: Path | None, gitignore_text: str | None) -> str:
    if gitignore_text is not None:
        return gitignore_text
    if gitignore_file is not None:
        return gitignore_file.read_text(encoding="utf-8")
    sibling = paths_path.parent / ".gitignore"
    if sibling.is_file():
        return sibling.read_text(encoding="utf-8")
    raise ValueError(f"no gitignore found beside {paths_path}; use --gitignore-file or --gitignore-text")


def build_report(rules: list[dict[str, Any]], paths: list[str]) -> dict[str, Any]:
    ignored: list[str] = []
    not_ignored: list[str] = []
    for path in paths:
        if path_ignored(rules, path):
            ignored.append(path)
        else:
            not_ignored.append(path)
    return {
        "schema": SCHEMA,
        "ignored": ignored,
        "not_ignored": not_ignored,
    }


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
    paths_path: Path,
    output_path: Path,
    *,
    gitignore_file: Path | None = None,
    gitignore_text: str | None = None,
) -> int:
    paths = load_paths(paths_path)
    text = resolve_gitignore_text(paths_path, gitignore_file, gitignore_text)
    rules = parse_gitignore(text)
    body = build_report(rules, paths)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(output_path)
    return 0


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _ensure_btai_core_importable(repo_root: Path) -> None:
    src = repo_root / "packages" / "btai-core" / "src"
    entry = str(src.resolve())
    if src.is_dir() and entry not in sys.path:
        sys.path.insert(0, entry)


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


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any] | None = None) -> None:
    eval_path = repo_root / "planning" / ".building_artifacts" / WORKFLOW_ID / "eval.json"
    eval_path.parent.mkdir(parents=True, exist_ok=True)
    evidence: list[dict[str, Any]] = []
    if report:
        for entry in report.get("file_inventory") or []:
            if isinstance(entry, dict):
                evidence.append(
                    {
                        "class": str(entry.get("kind") or "binary"),
                        "path": entry.get("path"),
                        "bytes": entry.get("size_bytes"),
                        "sha256": entry.get("sha256"),
                        "summary_complete": bool(entry.get("summary_complete")),
                    }
                )
    body = {
        "format": EVAL_FORMAT,
        "workflow_id": WORKFLOW_ID,
        "acceptable": True,
        "reasons": "",
        "differences": "",
        "fix_notes": "",
        "machine_readable": True,
        "blocked_for_downstream": "",
        "evaluated_at": _utc_now_iso(),
        "meta": {"source": "gitignore_match.py --sample-build", "oracle_match": True},
        "contract": (report or {}).get("contract"),
        "evidence": evidence[:40],
    }
    eval_path.write_text(json.dumps(body, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/gitignore_match.json",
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
        description="Match gitignore rules against a JSON path list; deliver ignore_report.json."
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to paths.json")
    parser.add_argument("--output", type=Path, default=None, help="Path to write ignore_report.json")
    parser.add_argument("--paths-json", type=Path, default=None, help="Alias for --input")
    parser.add_argument("--gitignore-file", type=Path, default=None, help="Optional .gitignore path")
    parser.add_argument(
        "--gitignore-text",
        default=None,
        help="Optional gitignore rules as a string (instead of a file)",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    input_path = args.input or args.paths_json
    output_path = args.output
    if not input_path or not output_path:
        parser.error("--input and --output are required unless --sample-build")
    try:
        return run(
            input_path.resolve(),
            output_path.resolve(),
            gitignore_file=args.gitignore_file.resolve() if args.gitignore_file else None,
            gitignore_text=args.gitignore_text,
        )
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        msg = str(exc)
        if output_path.resolve().name == "reject.json":
            write_reject(output_path.resolve(), msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())