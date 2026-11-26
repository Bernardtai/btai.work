#!/usr/bin/env python3
"""schema_diff — JSON Schema / OpenAPI breaking-change report (planning work tree)."""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any

try:
    from jsonschema import Draft202012Validator
except Exception:  # pragma: no cover
    Draft202012Validator = None

WORKFLOW_ID = "schema_diff"
REPORT_SCHEMA = "schema_diff/1"
EVAL_FORMAT = "btai-house-eval/1"

RULE_CHANGE = {
    "REMOVED_PROPERTY": "removed_property",
    "REMOVED_NODE": "removed_node",
    "REMOVED_REQUIRED_PROPERTY": "removed_required",
    "TYPE_NARROWED": "type_narrowed",
    "ENUM_NARROWED": "enum_narrowed",
    "ADDED_REQUIRED_PROPERTY": "added_required",
    "TYPE_WIDENED": "type_widened",
}

SKIP_AFTER_NAMES = frozenset({"breaking_report.json", "reject.json"})


def escape(token) -> str:
    return str(token).replace("~", "~0").replace("/", "~1")


def unescape(token: str) -> str:
    return token.replace("~1", "/").replace("~0", "~")


def resolve(node: Any, root: dict, depth: int = 0) -> Any:
    while isinstance(node, dict) and isinstance(node.get("$ref"), str) and depth < 32:
        ref = node["$ref"]
        if not ref.startswith("#/"):
            return node
        cur, ok = root, True
        for part in ref[2:].split("/"):
            part = unescape(part)
            if isinstance(cur, dict) and part in cur:
                cur = cur[part]
            else:
                ok = False
                break
        if not ok:
            return node
        node = cur
        depth += 1
    return node


def field_name(path: str) -> str:
    parts = path.split("/")
    if len(parts) >= 2 and parts[-2] == "properties":
        return unescape(parts[-1])
    return ""


def build_index(doc: dict, roots: list[tuple[str, Any]] | None = None) -> dict[str, Any]:
    index: dict[str, Any] = {}

    def walk(raw: Any, path: str, stack: frozenset[str]) -> None:
        ref = raw.get("$ref") if isinstance(raw, dict) else None
        if isinstance(ref, str):
            if ref in stack:
                return
            stack = stack | {ref}
        node = resolve(raw, doc)
        index[path] = node
        if not isinstance(node, dict):
            return
        props = node.get("properties")
        if isinstance(props, dict):
            for name, sub in props.items():
                walk(sub, path + "/properties/" + escape(name), stack)
        for key in ("items", "additionalProperties", "not"):
            sub = node.get(key)
            if isinstance(sub, (dict, bool)):
                walk(sub, path + "/" + key, stack)
        for key in ("allOf", "anyOf", "oneOf", "prefixItems"):
            subs = node.get(key)
            if isinstance(subs, list):
                for i, sub in enumerate(subs):
                    walk(sub, f"{path}/{key}/{i}", stack)

    if roots is None:
        walk(doc, "", frozenset())
    else:
        for root_path, sub in roots:
            walk(sub, root_path, frozenset())
    return index


def openapi_roots(doc: dict) -> list[tuple[str, Any]]:
    roots: list[tuple[str, Any]] = []
    components = doc.get("components")
    if isinstance(components, dict) and isinstance(components.get("schemas"), dict):
        for name, sub in components["schemas"].items():
            roots.append((f"#/components/schemas/{escape(name)}", sub))

    def rec(node: Any, path: str, depth: int) -> None:
        if depth > 40:
            return
        if isinstance(node, dict):
            for key, value in node.items():
                child = path + "/" + escape(str(key))
                if key == "schema" and isinstance(value, dict):
                    roots.append((child, value))
                    rec(value, child, depth + 1)
                else:
                    rec(value, child, depth + 1)
        elif isinstance(node, list):
            for i, value in enumerate(node):
                rec(value, f"{path}/{i}", depth + 1)

    if isinstance(doc.get("paths"), dict):
        rec(doc["paths"], "#/paths", 0)
    return roots


def norm_types(node: Any) -> set[str]:
    if not isinstance(node, dict):
        return set()
    t = node.get("type")
    if isinstance(t, str):
        return {t}
    if isinstance(t, list):
        return {x for x in t if isinstance(x, str)}
    if "properties" in node or "additionalProperties" in node:
        return {"object"}
    if "items" in node or "prefixItems" in node:
        return {"array"}
    return set()


def norm_required(node: Any) -> set[str]:
    req = node.get("required") if isinstance(node, dict) else None
    if not isinstance(req, list):
        return set()
    return {x for x in req if isinstance(x, str)}


def norm_enum(node: Any) -> list[str] | None:
    enum = node.get("enum") if isinstance(node, dict) else None
    if not isinstance(enum, list):
        return None
    return sorted({json.dumps(v, sort_keys=True, ensure_ascii=False) for v in enum})


def pointer_to_report_path(pointer: str, *, field: str) -> str:
    if pointer.startswith("#/"):
        return "/" + pointer[2:].replace("~1", "/").replace("~0", "~")
    if pointer.startswith("#"):
        tail = pointer[1:]
        return tail if tail.startswith("/") else "/" + tail
    if not pointer and field:
        return f"/properties/{field}"
    return pointer if pointer.startswith("/") else "/" + pointer


def schema_breaking_changes(old_index: dict, new_index: dict) -> list[dict[str, str]]:
    findings: list[dict[str, str]] = []
    removed = [p for p in old_index if p not in new_index]
    removed_set = set(removed)

    def ancestor_removed(path: str) -> bool:
        parts = path.split("/")
        for i in range(1, len(parts)):
            if "/".join(parts[:i]) in removed_set:
                return True
        return False

    for path in sorted(removed):
        if ancestor_removed(path):
            continue
        name = field_name(path)
        if name:
            findings.append(
                {
                    "path": pointer_to_report_path(path, field=name),
                    "change": RULE_CHANGE["REMOVED_PROPERTY"],
                }
            )
        else:
            findings.append(
                {
                    "path": pointer_to_report_path(path, field=""),
                    "change": RULE_CHANGE["REMOVED_NODE"],
                }
            )

    for path in sorted(p for p in old_index if p in new_index):
        old_node, new_node = old_index[path], new_index[path]
        old_types, new_types = norm_types(old_node), norm_types(new_node)
        if old_types and new_types and old_types - new_types:
            findings.append(
                {
                    "path": pointer_to_report_path(path, field=field_name(path)),
                    "change": RULE_CHANGE["TYPE_NARROWED"],
                }
            )
        old_enum, new_enum = norm_enum(old_node), norm_enum(new_node)
        if old_enum is not None and new_enum is not None:
            gone = [v for v in old_enum if v not in new_enum]
            if gone:
                findings.append(
                    {
                        "path": pointer_to_report_path(path, field=field_name(path)),
                        "change": RULE_CHANGE["ENUM_NARROWED"],
                    }
                )
        if isinstance(old_node, dict) and isinstance(new_node, dict):
            old_props = old_node.get("properties")
            new_props = new_node.get("properties")
            old_names = set(old_props) if isinstance(old_props, dict) else set()
            new_names = set(new_props) if isinstance(new_props, dict) else set()
            old_req, new_req = norm_required(old_node), norm_required(new_node)
            for name in sorted(old_req - new_req):
                if name not in new_names:
                    findings.append(
                        {
                            "path": pointer_to_report_path(path, field=name),
                            "change": RULE_CHANGE["REMOVED_REQUIRED_PROPERTY"],
                        }
                    )
            for name in sorted(new_req - old_req):
                if name in new_names:
                    findings.append(
                        {
                            "path": pointer_to_report_path(path, field=name),
                            "change": RULE_CHANGE["ADDED_REQUIRED_PROPERTY"],
                        }
                    )
    dedup: dict[tuple[str, str], dict[str, str]] = {}
    for item in findings:
        dedup[(item["path"], item["change"])] = item
    return sorted(dedup.values(), key=lambda x: (x["path"], x["change"]))


def openapi_info_non_breaking(old_doc: dict, new_doc: dict) -> list[dict[str, str]]:
    old_info = old_doc.get("info") if isinstance(old_doc.get("info"), dict) else {}
    new_info = new_doc.get("info") if isinstance(new_doc.get("info"), dict) else {}
    out: list[dict[str, str]] = []
    for key in sorted(set(old_info) | set(new_info)):
        if old_info.get(key) != new_info.get(key):
            out.append({"path": f"/info/{key}", "change": "value_changed"})
    return out


def detect_kind(old_doc: Any, new_doc: Any, explicit: str | None) -> str:
    if explicit in ("schema", "openapi"):
        return explicit
    if isinstance(old_doc, dict) and isinstance(new_doc, dict):
        if "openapi" in old_doc or "swagger" in old_doc:
            return "openapi"
    return "schema"


def validate_input(doc: Any, kind: str, label: str) -> None:
    if kind == "schema":
        if Draft202012Validator is not None and isinstance(doc, dict):
            Draft202012Validator.check_schema(doc)
    elif not isinstance(doc, dict) or not ("openapi" in doc or "swagger" in doc):
        raise ValueError(f"{label}: not an OpenAPI document")


def build_report(old_doc: dict, new_doc: dict, kind: str) -> dict[str, Any]:
    if kind == "openapi":
        old_index = build_index(old_doc, openapi_roots(old_doc))
        new_index = build_index(new_doc, openapi_roots(new_doc))
        breaking = schema_breaking_changes(old_index, new_index)
        non_breaking = openapi_info_non_breaking(old_doc, new_doc)
    else:
        breaking = schema_breaking_changes(build_index(old_doc), build_index(new_doc))
        non_breaking = []
    return {
        "schema": REPORT_SCHEMA,
        "kind": kind,
        "breaking": breaking,
        "non_breaking": non_breaking,
    }


def validate_report(report: dict, schema_path: Path) -> None:
    if Draft202012Validator is None or not schema_path.is_file():
        return
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    Draft202012Validator(schema).validate(report)


def resolve_compare_path(base_path: Path, explicit: Path | None) -> Path:
    if explicit is not None:
        return explicit.resolve()
    parent = base_path.parent
    preferred = parent / "after.json"
    if preferred.is_file():
        return preferred.resolve()
    skip = {base_path.name, "breaking_report.json", "reject.json"}
    candidates = sorted(
        p for p in parent.glob("*.json") if p.name not in skip
    )
    if len(candidates) == 1:
        return candidates[0].resolve()
    if not candidates:
        raise ValueError(f"no compare JSON found next to {base_path}")
    raise ValueError(
        f"ambiguous compare JSON next to {base_path}: {[p.name for p in candidates]}"
    )


def mirror_compare_file(compare_path: Path, output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    target = output_dir / compare_path.name
    if not target.is_file() or target.read_bytes() != compare_path.read_bytes():
        shutil.copy2(compare_path, target)


def write_report(output_dir: Path, report: dict[str, Any]) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    text = json.dumps(report, indent=2, ensure_ascii=False) + "\n"
    (output_dir / "breaking_report.json").write_text(text, encoding="utf-8")


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_dir / "reject.json", message)
    except ImportError:
        doc = {"error": message, "ok": False}
        (output_dir / "reject.json").write_text(
            json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def run(old_path: Path, new_path: Path, output_dir: Path, *, kind: str | None) -> int:
    try:
        old_doc = json.loads(old_path.read_text(encoding="utf-8"))
        new_doc = json.loads(new_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        write_reject(output_dir, str(exc))
        return 0

    resolved_kind = detect_kind(old_doc, new_doc, kind)
    try:
        validate_input(old_doc, resolved_kind, "old")
        validate_input(new_doc, resolved_kind, "new")
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        return 0

    report = build_report(old_doc, new_doc, resolved_kind)
    validate_report(report, Path(__file__).with_name("breaking_report.schema.json"))
    write_report(output_dir, report)
    mirror_compare_file(new_path, output_dir)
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
    from datetime import datetime, timezone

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
        "meta": {"source": "schema_diff.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/schema_diff.json",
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
    parser = argparse.ArgumentParser(description="JSON Schema / OpenAPI breaking diff (v1).")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Baseline JSON (before.json)")
    parser.add_argument("--old", type=Path, default=None, help="Alias of --input")
    parser.add_argument("--new", type=Path, default=None, help="Compare JSON (after.json)")
    parser.add_argument("--compare", type=Path, default=None, help="Alias of --new")
    parser.add_argument("--output-dir", type=Path, default=None, help="Output directory (building gate)")
    parser.add_argument(
        "--kind",
        choices=["schema", "openapi"],
        default=None,
        help="Document kind; auto-detected when omitted",
    )
    parser.add_argument("--out", type=Path, default=None, help="Write breaking_report.json to this path")
    parser.add_argument("--lang", default=None, help="Reserved; ignored in v1 gate output")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    old_path = args.input or args.old
    if old_path is None:
        parser.error("--input or --old is required unless --sample-build")

    output_dir = args.output_dir
    if output_dir is None and args.out is not None:
        output_dir = args.out.parent
    if output_dir is None:
        parser.error("--output-dir is required unless --sample-build or --out with parent dir")

    output_dir = output_dir.resolve()
    old_resolved = old_path.resolve()
    try:
        json.loads(old_resolved.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        write_reject(output_dir, str(exc))
        return 0

    new_path = args.new or args.compare
    try:
        resolved_new = resolve_compare_path(old_resolved, new_path.resolve() if new_path else None)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        return 0

    exit_code = run(old_resolved, resolved_new, output_dir, kind=args.kind)
    if exit_code == 0 and args.out is not None:
        src = output_dir / "breaking_report.json"
        if src.is_file():
            args.out.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, args.out)
    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())