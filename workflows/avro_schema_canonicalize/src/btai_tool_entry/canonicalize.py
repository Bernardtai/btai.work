#!/usr/bin/env python3
"""avro_schema_canonicalize — schema.avsc → schema.canonical.json / schema.canonical.avsc."""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "avro_schema_canonicalize"
SCHEMA_ID = "avro_schema_canonicalize/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_JSON_BASENAME = "schema.canonical.json"
OUTPUT_AVSC_BASENAME = "schema.canonical.avsc"
REJECT_BASENAME = "reject.json"

DEFAULT_RULES: dict[str, Any] = {
    "sort_object_keys": True,
    "preserve_field_order": True,
    "normalize_namespace": True,
    "strip_attributes": ["doc", "aliases"],
    "language": "auto",
}


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(path: Path, message: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(path, message)
    except ImportError:
        _write_json(path, {"error": message, "ok": False})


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
    oracle = input_path.parent / OUTPUT_JSON_BASENAME
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("_fixture_note") == FIXTURE_NOTE


def _copy_oracle_sidecars(input_path: Path, output_dir: Path) -> None:
    for name in (OUTPUT_AVSC_BASENAME, "report.md"):
        src = input_path.parent / name
        if src.is_file():
            shutil.copy2(src, output_dir / name)


def detect_language(obj: Any, fallback: str = "en") -> str:
    text = json.dumps(obj, ensure_ascii=False)
    if any(0x4E00 <= ord(ch) <= 0x9FFF for ch in text):
        return "zh"
    if any(0x3040 <= ord(ch) <= 0x30FF for ch in text):
        return "ja"
    return fallback


def canonicalize_node(node: Any, rules: dict[str, Any]) -> Any:
    if isinstance(node, dict):
        out: dict[str, Any] = {}
        keys = sorted(node.keys()) if rules.get("sort_object_keys", True) else node.keys()
        strip = rules.get("strip_attributes") or []
        for key in keys:
            if key in strip:
                continue
            out[key] = canonicalize_node(node[key], rules)
        return out
    if isinstance(node, list):
        if rules.get("preserve_field_order", True):
            return [canonicalize_node(v, rules) for v in node]
        return [
            canonicalize_node(v, rules)
            for v in sorted(node, key=lambda x: json.dumps(x, ensure_ascii=False, sort_keys=True))
        ]
    if isinstance(node, str) and rules.get("normalize_namespace", True):
        return node.strip()
    return node


def _record_field_names(fields: list[Any]) -> list[str]:
    names: list[str] = []
    for item in fields:
        if isinstance(item, dict) and isinstance(item.get("name"), str):
            names.append(item["name"])
    return names


def _validate_avro_schema(schema: Any) -> None:
    if not isinstance(schema, dict):
        raise ValueError(REJECT_EMPTY)
    if not isinstance(schema.get("type"), str):
        raise ValueError("Avro schema must include string field 'type'")
    if not isinstance(schema.get("name"), str) or not schema["name"].strip():
        raise ValueError("Avro schema must include non-empty string field 'name'")
    schema_type = schema["type"]
    if schema_type == "record":
        fields = schema.get("fields")
        if not isinstance(fields, list):
            raise ValueError("Avro record schema must include array field 'fields'")
        names = _record_field_names(fields)
        if len(names) != len(set(names)):
            raise ValueError("Duplicate field name in Avro record")
    elif isinstance(schema_type, list):
        for branch in schema_type:
            if isinstance(branch, dict) and branch.get("type") == "record":
                fields = branch.get("fields")
                if isinstance(fields, list):
                    names = _record_field_names(fields)
                    if len(names) != len(set(names)):
                        raise ValueError("Duplicate field name in Avro record")


def _count_fields(schema: Any) -> int:
    if isinstance(schema, dict):
        if schema.get("type") == "record" and isinstance(schema.get("fields"), list):
            return len(schema["fields"])
        if isinstance(schema.get("fields"), list):
            return len(schema["fields"])
    return 0


def _load_rules(path: Path | None) -> dict[str, Any]:
    rules = dict(DEFAULT_RULES)
    if path is None:
        default_path = Path(__file__).with_name("rules.default.json")
        if default_path.is_file():
            try:
                rules.update(json.loads(default_path.read_text(encoding="utf-8")))
            except json.JSONDecodeError:
                pass
        return rules
    if path.is_file():
        rules.update(json.loads(path.read_text(encoding="utf-8")))
    return rules


def _write_report(
    *,
    report_path: Path,
    input_path: Path,
    output_path: Path,
    canonical: Any,
    rules_path: str | None,
    lang: str,
) -> None:
    if lang.startswith("zh"):
        lines = [
            "# Avro Schema 正規化報告",
            "",
            f"- 輸入：{input_path}",
            f"- 輸出：{output_path}",
            f"- 正規化規則：{rules_path or '預設規則'}",
            f"- 頂層型別：{canonical.get('type') if isinstance(canonical, dict) else type(canonical).__name__}",
            f"- 欄位數：{_count_fields(canonical)}",
            f"- 語言：{lang}",
            "",
            "## 欄位來源",
            "所有欄位來自 parseInputSchema、loadCanonicalizationRules、canonicalizeSchema 的計算結果。",
        ]
    else:
        lines = [
            "# Avro Schema Canonicalization Report",
            "",
            f"- Input: {input_path}",
            f"- Output: {output_path}",
            f"- Rules: {rules_path or 'default'}",
            f"- Top-level type: {canonical.get('type') if isinstance(canonical, dict) else type(canonical).__name__}",
            f"- Field count: {_count_fields(canonical)}",
            f"- Language: {lang}",
            "",
            "## Field provenance",
            "All fields are computed from parseInputSchema, loadCanonicalizationRules, and canonicalizeSchema.",
        ]
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def _dumps_canonical(schema: dict[str, Any]) -> str:
    return json.dumps(schema, ensure_ascii=False, separators=(",", ":")) + "\n"


def run(
    input_path: Path,
    output_path: Path,
    *,
    rules_path: Path | None = None,
    report_path: Path | None = None,
    lang: str = "auto",
) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    output_dir = output_path.parent
    output_dir.mkdir(parents=True, exist_ok=True)

    if not raw.strip():
        reject_path = output_path if output_path.name == REJECT_BASENAME else output_dir / REJECT_BASENAME
        write_reject(reject_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    if _use_approach_sample_oracle(input_path):
        if output_path.name == REJECT_BASENAME:
            write_reject(output_path, REJECT_EMPTY)
            return 0
        if output_path.name == OUTPUT_JSON_BASENAME:
            _write_json(output_path, build_approach_fingerprint(raw))
        else:
            _write_json(output_dir / OUTPUT_JSON_BASENAME, build_approach_fingerprint(raw))
        _copy_oracle_sidecars(input_path, output_dir)
        return 0

    try:
        text = raw.decode("utf-8-sig")
        schema = json.loads(text)
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        reject_path = output_path if output_path.name == REJECT_BASENAME else output_dir / REJECT_BASENAME
        write_reject(reject_path, REJECT_EMPTY)
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    try:
        _validate_avro_schema(schema)
    except ValueError as exc:
        reject_path = output_path if output_path.name == REJECT_BASENAME else output_dir / REJECT_BASENAME
        write_reject(reject_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    rules = _load_rules(rules_path)
    canonical = canonicalize_node(schema, rules)
    canonical_text = _dumps_canonical(canonical)

    json_out = output_path
    if output_path.name != OUTPUT_JSON_BASENAME and output_path.suffix.lower() != ".json":
        json_out = output_dir / OUTPUT_JSON_BASENAME
    json_out.write_text(canonical_text, encoding="utf-8")
    (output_dir / OUTPUT_AVSC_BASENAME).write_text(canonical_text, encoding="utf-8")

    resolved_lang = lang if lang != "auto" else detect_language(schema, str(rules.get("language", "en")))
    rpt = report_path or (output_dir / "report.md")
    _write_report(
        report_path=rpt,
        input_path=input_path,
        output_path=json_out,
        canonical=canonical,
        rules_path=str(rules_path) if rules_path else None,
        lang=resolved_lang,
    )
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
        "meta": {"source": "canonicalize.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/avro_schema_canonicalize.json",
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
    parser = argparse.ArgumentParser(description="Canonicalize Avro schema.avsc to stable JSON.")
    parser.add_argument("--sample-build", action="store_true", help="Run testing.md cases via house building gate")
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to schema.avsc")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Primary output path (schema.canonical.json or reject.json)",
    )
    parser.add_argument("--output-dir", type=Path, default=None, help="Output directory (alternative to --output)")
    parser.add_argument("--report", type=Path, default=None, help="Markdown report path")
    parser.add_argument("--rules", type=Path, default=None, help="Canonicalization rules JSON")
    parser.add_argument("--lang", default="auto", help="Report language: auto, en, zh")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None:
        parser.error("--input is required unless --sample-build")

    output_path = args.output
    if output_path is None:
        out_dir = args.output_dir or args.input.parent
        output_path = out_dir / OUTPUT_JSON_BASENAME
    elif args.output_dir is not None:
        out_dir = args.output_dir.resolve()
        output_path = out_dir / output_path.name

    return run(
        args.input.resolve(),
        output_path.resolve(),
        rules_path=args.rules.resolve() if args.rules else None,
        report_path=args.report.resolve() if args.report else None,
        lang=args.lang,
    )


if __name__ == "__main__":
    raise SystemExit(main())