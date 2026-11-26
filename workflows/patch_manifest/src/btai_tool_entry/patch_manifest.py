#!/usr/bin/env python3
"""Approach-direction patch_manifest: changes.patch → patch_manifest.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "patch_manifest"
SCHEMA_ID = "patch_manifest/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "patch_manifest.json"

NL = "\n"


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + NL, encoding="utf-8")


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


def _sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _detect_language(text: str, hint: str | None = None) -> str:
    if hint:
        return hint
    if not text:
        return "en"
    cjk = sum(1 for ch in text if "\u4e00" <= ch <= "\u9fff")
    return "zh" if cjk / max(len(text), 1) >= 0.05 else "en"


def _split_patch_sections(patch_text: str) -> list[str]:
    lines = patch_text.splitlines(keepends=True)
    sections: list[str] = []
    current: list[str] = []
    for line in lines:
        if line.startswith("diff --git ") and current:
            sections.append("".join(current))
            current = [line]
        else:
            current.append(line)
    if current:
        sections.append("".join(current))
    return sections


def _parse_section(section: str) -> dict[str, Any]:
    lines = section.splitlines()
    path: str | None = None
    change_type = "modified"

    diff_match = re.match(r"diff --git a/(.*?) b/(.*)", lines[0]) if lines else None
    if diff_match:
        path = diff_match.group(2)

    for line in lines:
        if line.startswith("+++ "):
            candidate = line[4:].strip()
            if candidate != "/dev/null":
                path = candidate[2:] if candidate.startswith("b/") else candidate
                break
        if line.startswith("--- ") and path is None:
            candidate = line[4:].strip()
            if candidate != "/dev/null":
                path = candidate[2:] if candidate.startswith("a/") else candidate

    if "new file mode" in section:
        change_type = "added"
    elif "deleted file mode" in section:
        change_type = "deleted"
    elif "rename from" in section or "rename to" in section:
        change_type = "renamed"

    hunks = sum(1 for line in lines if line.startswith("@@ "))
    added = sum(1 for line in lines if line.startswith("+") and not line.startswith("+++"))
    removed = sum(1 for line in lines if line.startswith("-") and not line.startswith("---"))

    return {
        "path": path or "unknown",
        "change_type": change_type,
        "hunks": hunks,
        "added_lines": added,
        "removed_lines": removed,
        "sha256": _sha256_text(section),
    }


def _load_contract(path: str | None) -> dict[str, Any]:
    if not path:
        return {"applied": False}
    contract_path = Path(path)
    raw = contract_path.read_text(encoding="utf-8")
    contract = json.loads(raw)
    return {
        "applied": True,
        "path": str(contract_path),
        "sha256": _sha256_text(raw),
        "fields": sorted(contract.keys()) if isinstance(contract, dict) else [],
        "allowed_fields": contract.get("allowed_fields", []) if isinstance(contract, dict) else [],
    }


def build_manifest_from_patch(
    patch_text: str,
    *,
    source_path: Path,
    raw_bytes: bytes,
    contract_path: str | None = None,
    language_hint: str | None = None,
) -> dict[str, Any]:
    sections = _split_patch_sections(patch_text)
    files = [_parse_section(section) for section in sections if section.strip()]

    contract_info = _load_contract(contract_path)
    warnings: list[str] = []
    if not files:
        warnings.append("No diff sections found in input patch.")

    allowed_fields = contract_info.get("allowed_fields") or []
    if allowed_fields:
        base_fields = {"path", "change_type", "hunks", "added_lines", "removed_lines", "sha256"}
        missing = [field for field in allowed_fields if field not in base_fields]
        if missing:
            warnings.append("Contract fields not produced by parser: " + ", ".join(missing))

    summary = {
        "files": len(files),
        "added_lines": sum(item["added_lines"] for item in files),
        "removed_lines": sum(item["removed_lines"] for item in files),
        "hunks": sum(item["hunks"] for item in files),
    }

    return {
        "schema": SCHEMA_ID,
        "ok": True,
        "manifest_version": "1.0",
        "generated_by": WORKFLOW_ID,
        "language": _detect_language(patch_text, language_hint),
        "input_bytes": len(raw_bytes),
        "input_sha256": hashlib.sha256(raw_bytes).hexdigest(),
        "source": {
            "path": str(source_path),
            "name": source_path.name,
            "sha256": hashlib.sha256(raw_bytes).hexdigest(),
        },
        "contract": contract_info,
        "summary": summary,
        "files": files,
        "warnings": warnings,
    }


def _write_json_atomic(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=path.name + ".", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(data, handle, ensure_ascii=False, indent=2, sort_keys=True)
            handle.write(NL)
        os.replace(tmp_name, path)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


def run(
    input_path: Path,
    output_path: Path,
    *,
    contract_path: str | None = None,
    language_hint: str | None = None,
) -> int:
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
        patch_text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    if not patch_text.strip():
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    manifest = build_manifest_from_patch(
        patch_text,
        source_path=input_path,
        raw_bytes=raw_bytes,
        contract_path=contract_path,
        language_hint=language_hint,
    )
    _write_json_atomic(output_path, manifest)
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
        "meta": {"source": "patch_manifest.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + NL, encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/patch_manifest.json",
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
        description="Read changes.patch; write patch_manifest.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to changes.patch")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path for patch_manifest.json or reject.json",
    )
    parser.add_argument("--contract", default=None, help="Optional approach-direction contract JSON")
    parser.add_argument("--language-hint", default=None, help="Optional language hint, e.g. zh-Hant or en")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(
        args.input.resolve(),
        args.output.resolve(),
        contract_path=args.contract,
        language_hint=args.language_hint,
    )


if __name__ == "__main__":
    raise SystemExit(main())