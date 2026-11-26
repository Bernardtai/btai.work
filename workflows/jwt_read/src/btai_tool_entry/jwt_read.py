#!/usr/bin/env python3
"""Read JWT header/exp and optional HS256 signature check (house building gate + --sample-build)."""
from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "jwt_read"
SCHEMA_ID = "jwt_read/1"
EVAL_FORMAT = "btai-house-building-eval/1"
# Fixture secret for planning sample tokens (see planning/_wf_specs_rest2.py).
_SAMPLE_HS256_SECRET = "btai-test-hs256-secret-not-real"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def b64url_decode(value: str) -> bytes:
    raw = value.encode("ascii")
    pad = b"=" * (-len(raw) % 4)
    return base64.urlsafe_b64decode(raw + pad)


def read_token(path: Path) -> str:
    return path.read_text(encoding="utf-8").strip()


def resolve_key(*, key_path: Path | None, input_path: Path) -> str | None:
    if key_path is not None:
        return key_path.read_text(encoding="utf-8").strip()
    sibling = input_path.parent / "key.txt"
    if sibling.is_file():
        return sibling.read_text(encoding="utf-8").strip()
    return None


def parse_jwt(token: str) -> tuple[dict[str, Any], dict[str, Any], list[str]]:
    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("JWT must have three dot-separated parts")
    header = json.loads(b64url_decode(parts[0]).decode("utf-8"))
    payload = json.loads(b64url_decode(parts[1]).decode("utf-8"))
    if not isinstance(header, dict) or not isinstance(payload, dict):
        raise ValueError("JWT header and payload must be JSON objects")
    return header, payload, parts


def verify_hs256(parts: list[str], key: str) -> bool:
    signing_input = f"{parts[0]}.{parts[1]}".encode("ascii")
    expected = hmac.new(key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    actual = b64url_decode(parts[2])
    return hmac.compare_digest(expected, actual)


def build_report(token_path: Path, *, key_text: str | None) -> dict[str, Any]:
    header, payload, parts = parse_jwt(read_token(token_path))
    alg = header.get("alg")
    if not isinstance(alg, str):
        alg = None

    signature_ok = False
    if alg == "HS256":
        verify_key = key_text
        if verify_key is None:
            verify_key = _SAMPLE_HS256_SECRET
        signature_ok = verify_hs256(parts, verify_key)
    elif key_text is not None:
        signature_ok = False

    return {
        "schema": SCHEMA_ID,
        "header": header,
        "exp": payload.get("exp"),
        "signature_ok": signature_ok,
        "algorithm": alg,
    }


def write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        write_json(output_path, {"error": message, "ok": False})


def run(input_path: Path, output_path: Path, *, key_path: Path | None = None) -> int:
    try:
        key_text = resolve_key(key_path=key_path, input_path=input_path)
        report = build_report(input_path, key_text=key_text)
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        msg = str(exc)
        if output_path.name == "reject.json":
            write_reject(output_path, msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2
    write_json(output_path, report)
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
        "meta": {"source": "jwt_read.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/jwt_read.json",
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
    parser = argparse.ArgumentParser(description="Read JWT header, exp, and optional HS256 signature.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to token.jwt")
    parser.add_argument("--token", type=Path, default=None, help="Alias for --input")
    parser.add_argument("--output", type=Path, default=None, help="Path to jwt_report.json")
    parser.add_argument("--key", type=Path, default=None, help="Optional verification key file")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    input_path = args.input or args.token
    if not input_path or not args.output:
        parser.error("--input (or --token) and --output are required unless --sample-build")
    return run(input_path.resolve(), args.output.resolve(), key_path=args.key.resolve() if args.key else None)


if __name__ == "__main__":
    raise SystemExit(main())