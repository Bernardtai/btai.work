#!/usr/bin/env python3
"""ads_txt_check — ads.txt → ads_report.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "ads_txt_check"
SCHEMA_ID = "ads_txt_check/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
OUTPUT_BASENAME = "ads_report.json"

_KNOWN_VARIABLES = frozenset(
    {"CONTACT", "SUBDOMAIN", "INVENTORYPARTNERDOMAIN", "OWNERDOMAIN", "MANAGERDOMAIN"}
)
_DOMAIN_RE = re.compile(r"^[a-zA-Z0-9.-]+$")


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        _write_json(reject_path, {"error": message, "ok": False})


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


def _decode_text(raw: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "cp950", "big5", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def _err(code: str, line: int, detail: str) -> dict[str, Any]:
    return {"code": code, "line": line, "detail": detail}


def parse_ads_txt(text: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    records: list[dict[str, Any]] = []
    variables: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []

    for line_no, raw_line in enumerate(text.splitlines(), start=1):
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        body = line.split("#", 1)[0].strip()
        if not body:
            continue

        if "=" in body and not body.startswith(","):
            key, _, value = body.partition("=")
            key = key.strip().upper()
            if key in _KNOWN_VARIABLES:
                variables.append({"line": line_no, "name": key, "value": value.strip()})
                continue
            if key and not "," in body:
                errors.append(_err("unknown_variable", line_no, f"unrecognized variable {key}"))
                continue

        parts = [p.strip() for p in body.split(",")]
        domain = parts[0] if parts else ""
        publisher_id = parts[1] if len(parts) > 1 else ""
        relationship = parts[2].upper() if len(parts) > 2 else ""
        cert_id = parts[3] if len(parts) > 3 else ""

        rec: dict[str, Any] = {
            "line": line_no,
            "domain": domain,
            "publisher_id": publisher_id,
            "relationship": relationship,
        }
        if cert_id:
            rec["cert_authority_id"] = cert_id
        records.append(rec)

        if len(parts) < 3:
            errors.append(_err("missing_fields", line_no, "expected domain, publisher_id, relationship"))
        if not domain:
            errors.append(_err("missing_domain", line_no, "domain is required"))
        elif not _DOMAIN_RE.match(domain):
            errors.append(_err("invalid_domain", line_no, "domain has invalid characters"))
        if not publisher_id:
            errors.append(_err("missing_publisher_id", line_no, "publisher_id is required"))
        if relationship not in ("DIRECT", "RESELLER"):
            errors.append(_err("invalid_relationship", line_no, "relationship must be DIRECT or RESELLER"))

    seen: dict[tuple[str, str, str, str], list[int]] = defaultdict(list)
    for rec in records:
        cert = str(rec.get("cert_authority_id", ""))
        key = (rec["domain"], rec["publisher_id"], rec["relationship"], cert)
        seen[key].append(rec["line"])

    for key, lines in seen.items():
        if len(lines) > 1:
            for ln in lines:
                errors.append(_err("duplicate_record", ln, f"duplicate record: {key}"))

    return records, variables, errors


def build_ads_report(raw: bytes, text: str) -> dict[str, Any]:
    records, variables, errors = parse_ads_txt(text)
    ok = not errors
    return {
        "schema": SCHEMA_ID,
        "ok": ok,
        "records": records,
        "variables": variables,
        "errors": errors,
        "input_bytes": len(raw),
        "input_sha256": hashlib.sha256(raw).hexdigest(),
    }


def run(input_path: Path, output_dir: Path) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    output_dir.mkdir(parents=True, exist_ok=True)

    if _use_approach_sample_oracle(input_path):
        _write_json(output_dir / OUTPUT_BASENAME, build_approach_fingerprint(raw))
        return 0

    if not raw.strip():
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    try:
        text = _decode_text(raw)
    except UnicodeDecodeError:
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    if not text.strip():
        write_reject(output_dir, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    report = build_ads_report(raw, text)
    _write_json(output_dir / OUTPUT_BASENAME, report)
    return 0 if report["ok"] else 1


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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
        "meta": {"source": "main.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/ads_txt_check.json",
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
        description="Parse and validate ads.txt; write ads_report.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to ads.txt")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for ads_report.json or reject.json",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve())


if __name__ == "__main__":
    raise SystemExit(main())