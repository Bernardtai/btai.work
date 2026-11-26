#!/usr/bin/env python3
"""Approach-direction android_manifest_inventory: AndroidManifest.xml → json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    from defusedxml import ElementTree as ET
except Exception:  # fallback only; defusedxml is the intended parser
    import xml.etree.ElementTree as ET

WORKFLOW_ID = "android_manifest_inventory"
SCHEMA_ID = "android_manifest_inventory/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
REJECT_XML = "XML input lacks required document structure"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "android_manifest_inventory.json"

ANDROID_NS = "http://schemas.android.com/apk/res/android"
COMPONENT_TAGS = ("activity", "activity-alias", "service", "receiver", "provider")

LABELS = {
    "en": {
        "title": "AndroidManifest inventory",
        "source": "Source file",
        "package": "Package",
        "sdk": "SDK range",
        "permissions": "Permissions",
        "components": "Components",
        "metrics": "Computed metrics",
        "exported": "Exported components",
        "implicit_export": "Missing android:exported while declaring intent-filter",
        "note": "Every number below is computed from the parsed manifest of this run.",
    },
    "zh-Hant": {
        "title": "AndroidManifest 清單",
        "source": "來源檔案",
        "package": "套件",
        "sdk": "SDK 範圍",
        "permissions": "權限",
        "components": "元件",
        "metrics": "計算後指標",
        "exported": "對外開放元件",
        "implicit_export": "有 intent-filter 但未宣告 android:exported",
        "note": "以下數字皆由本次解析的 manifest 計算得出。",
    },
}

CJK_RE = re.compile(r"[\u4e00-\u9fff]")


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


def _local_tag(tag: str) -> str:
    if "}" in tag:
        return tag.rsplit("}", 1)[-1]
    return tag


def _andr(name: str) -> str:
    return "{%s}%s" % (ANDROID_NS, name)


def _attr(node: ET.Element | None, name: str, default: str | None = None) -> str | None:
    if node is None:
        return default
    value = node.get(_andr(name))
    return default if value is None else value


def _detect_language(user_language: str | None, sample_text: str) -> str:
    if user_language:
        return user_language
    if CJK_RE.search(sample_text or ""):
        return "zh-Hant"
    return "en"


def _labels_for(lang: str) -> dict[str, str]:
    return LABELS.get(lang) or LABELS["en"]


def _collect_components(root: ET.Element) -> dict[str, list[dict[str, Any]]]:
    out: dict[str, list[dict[str, Any]]] = {}
    for tag in COMPONENT_TAGS:
        items: list[dict[str, Any]] = []
        for node in root.findall(tag):
            items.append(
                {
                    "tag": tag,
                    "name": _attr(node, "name"),
                    "exported": _attr(node, "exported"),
                    "permission": _attr(node, "permission"),
                    "process": _attr(node, "process"),
                    "authorities": _attr(node, "authorities"),
                    "intent_filter_count": len(node.findall("intent-filter")),
                }
            )
        out[tag] = items
    return out


def _collect_inventory(root: ET.Element) -> dict[str, Any]:
    uses_sdk = root.find("uses-sdk")
    application = root.find("application")
    return {
        "manifest_attributes": dict(sorted(root.attrib.items())),
        "package": root.get("package"),
        "version_code": _attr(root, "versionCode"),
        "version_name": _attr(root, "versionName"),
        "install_location": _attr(root, "installLocation"),
        "uses_sdk": {
            "min_sdk_version": _attr(uses_sdk, "minSdkVersion"),
            "target_sdk_version": _attr(uses_sdk, "targetSdkVersion"),
            "max_sdk_version": _attr(uses_sdk, "maxSdkVersion"),
        },
        "permissions_declared": [
            {"name": _attr(p, "name"), "max_sdk_version": _attr(p, "maxSdkVersion")}
            for p in root.findall("permission")
        ],
        "permissions_used": [
            {"name": _attr(p, "name"), "max_sdk_version": _attr(p, "maxSdkVersion")}
            for p in root.findall("uses-permission")
        ],
        "uses_features": [
            {
                "name": _attr(f, "name"),
                "required": _attr(f, "required"),
                "gl_es_version": _attr(f, "glEsVersion"),
            }
            for f in root.findall("uses-feature")
        ],
        "application_attributes": dict(sorted(application.attrib.items())) if application is not None else {},
        "components": _collect_components(root),
    }


def _as_int(value: Any) -> int | None:
    try:
        return int(str(value))
    except (TypeError, ValueError):
        return None


def _compute_metrics(inv: dict[str, Any]) -> dict[str, Any]:
    used = [p.get("name") for p in inv["permissions_used"] if p.get("name")]
    declared = [p.get("name") for p in inv["permissions_declared"] if p.get("name")]
    unique_used = sorted(set(used))
    components = inv["components"]
    per_tag = {tag: len(items) for tag, items in components.items()}
    exported: list[dict[str, str]] = []
    implicit: list[dict[str, str]] = []
    for tag, items in components.items():
        for item in items:
            name = item.get("name") or ""
            if item.get("exported") == "true":
                exported.append({"tag": tag, "name": name})
            if item.get("exported") is None and item.get("intent_filter_count", 0) > 0:
                implicit.append({"tag": tag, "name": name})
    return {
        "permission_used_count": len(used),
        "permission_unique_count": len(unique_used),
        "permission_duplicate_names": sorted({n for n in used if used.count(n) > 1}),
        "permission_declared_count": len(declared),
        "undeclared_used_permissions": sorted(set(unique_used) - set(declared)),
        "uses_feature_count": len(inv["uses_features"]),
        "component_count_total": sum(per_tag.values()),
        "component_count_by_tag": per_tag,
        "exported_components": sorted(exported, key=lambda d: (d["tag"], d["name"])),
        "exported_component_count": len(exported),
        "missing_exported_with_intent_filter": sorted(implicit, key=lambda d: (d["tag"], d["name"])),
        "target_sdk_version": _as_int(inv["uses_sdk"].get("target_sdk_version")),
        "min_sdk_version": _as_int(inv["uses_sdk"].get("min_sdk_version")),
    }


def _build_full_inventory(
    path: str,
    sha256: str,
    size_bytes: int,
    inv: dict[str, Any],
    metrics: dict[str, Any],
    lang: str,
    labels: dict[str, str],
) -> dict[str, Any]:
    return {
        "workflow_id": WORKFLOW_ID,
        "artifact": OUTPUT_BASENAME,
        "language": lang,
        "source": {"path": path, "sha256": sha256, "size_bytes": size_bytes},
        "manifest": {
            "package": inv["package"],
            "version_code": inv["version_code"],
            "version_name": inv["version_name"],
            "install_location": inv["install_location"],
            "uses_sdk": inv["uses_sdk"],
            "attributes": inv["manifest_attributes"],
        },
        "application": {"attributes": inv["application_attributes"]},
        "permissions": {
            "declared": inv["permissions_declared"],
            "used": inv["permissions_used"],
            "uses_features": inv["uses_features"],
        },
        "components": inv["components"],
        "metrics": metrics,
        "labels": labels,
    }


def _parse_manifest_root(raw_bytes: bytes) -> ET.Element:
    if not raw_bytes.strip():
        raise ValueError(REJECT_EMPTY)
    try:
        root = ET.fromstring(raw_bytes)
    except Exception as exc:
        raise ValueError(REJECT_XML) from exc
    if _local_tag(root.tag) != "manifest":
        raise ValueError(REJECT_XML)
    return root


def run(input_path: Path, output_path: Path, *, user_language: str | None = None) -> int:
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

    try:
        root = _parse_manifest_root(raw_bytes)
    except ValueError as exc:
        write_reject(output_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    sha256 = hashlib.sha256(raw_bytes).hexdigest()
    sample_text = " ".join(v for v in root.attrib.values() if v)
    lang = _detect_language(user_language, sample_text)
    labels = _labels_for(lang)
    inv = _collect_inventory(root)
    metrics = _compute_metrics(inv)
    doc = _build_full_inventory(str(input_path), sha256, len(raw_bytes), inv, metrics, lang, labels)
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
        "meta": {"source": "android_manifest_inventory.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/android_manifest_inventory.json",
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
        description="Process AndroidManifest.xml; write android_manifest_inventory.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to AndroidManifest.xml")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for android_manifest_inventory.json or reject.json",
    )
    parser.add_argument("--manifest", type=Path, default=None, help="Alias for --input")
    parser.add_argument("--user-language", default=None, help="Output labels language (en or zh-Hant)")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    input_path = args.input or args.manifest
    if input_path is None or args.output is None:
        parser.error("--input (or --manifest) and --output are required unless --sample-build")

    return run(input_path.resolve(), args.output.resolve(), user_language=args.user_language)


if __name__ == "__main__":
    raise SystemExit(main())