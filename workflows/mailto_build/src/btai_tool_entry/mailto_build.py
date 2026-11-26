#!/usr/bin/env python3
"""Build one mailto URI from draft JSON; write mailto.txt and check.json or reject.json."""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote

WORKFLOW_ID = "mailto_build"
EVAL_FORMAT = "btai-house-building-eval/1"
INVALID_FIELD = "Field {field!r} has an invalid type or value"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def load_draft(path: Path) -> dict[str, Any]:
    if not path.is_file():
        raise ValueError("Input file is empty or not usable")
    raw = path.read_text(encoding="utf-8")
    if not raw.strip():
        raise ValueError("Input file is empty or not usable")
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError("Input file is empty or not usable") from exc
    if not isinstance(data, dict):
        raise ValueError("JSON input must be a non-empty object")
    return data


def _has_crlf(value: str) -> bool:
    return "\r" in value or "\n" in value


def _parse_address(item: Any, field: str) -> str:
    if isinstance(item, str):
        addr = item.strip()
        if not addr or _has_crlf(addr):
            raise ValueError(INVALID_FIELD.format(field=field))
        return addr
    if isinstance(item, dict):
        raw = item.get("address")
        if not isinstance(raw, str):
            raise ValueError(INVALID_FIELD.format(field=field))
        addr = raw.strip()
        if not addr or _has_crlf(addr):
            raise ValueError(INVALID_FIELD.format(field=field))
        return addr
    raise ValueError(INVALID_FIELD.format(field=field))


def _parse_address_list(raw: Any, field: str) -> list[str]:
    if not isinstance(raw, list):
        raise ValueError(INVALID_FIELD.format(field=field))
    if not raw:
        raise ValueError(INVALID_FIELD.format(field=field))
    return [_parse_address(item, field) for item in raw]


def validate_draft(data: dict[str, Any]) -> dict[str, Any]:
    if "attachments" in data:
        raise ValueError("attachments are not accepted by mailto_build")

    to = _parse_address_list(data.get("to"), "to")
    out: dict[str, Any] = {"to": to}

    for field in ("cc", "bcc"):
        if field not in data:
            continue
        vals = _parse_address_list(data.get(field), field)
        if vals:
            out[field] = vals

    for field in ("subject", "body"):
        if field not in data:
            continue
        val = data[field]
        if not isinstance(val, str):
            raise ValueError(INVALID_FIELD.format(field=field))
        if _has_crlf(val):
            raise ValueError(INVALID_FIELD.format(field=field))
        out[field] = val

    return out


def _encode_addr(addr: str) -> str:
    return quote(addr, safe="")


def build_mailto_uri(fields: dict[str, Any]) -> str:
    uri = "mailto:" + ",".join(_encode_addr(a) for a in fields["to"])

    params: list[str] = []
    if fields.get("cc"):
        params.append("cc=" + ",".join(_encode_addr(a) for a in fields["cc"]))
    if fields.get("bcc"):
        params.append("bcc=" + ",".join(_encode_addr(a) for a in fields["bcc"]))
    if "subject" in fields:
        params.append("subject=" + quote(fields["subject"], safe=""))
    if "body" in fields:
        params.append("body=" + quote(fields["body"], safe=""))

    if params:
        uri += "?" + "&".join(params)
    return uri


def _recipient_count(fields: dict[str, Any]) -> int:
    n = len(fields["to"])
    n += len(fields.get("cc") or [])
    n += len(fields.get("bcc") or [])
    return n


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


def write_success(uri: str, fields: dict[str, Any], output_dir: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "mailto.txt").write_text(uri + "\n", encoding="utf-8")
    length = len(uri)
    _write_json(
        output_dir / "check.json",
        {
            "length": length,
            "recipient_count": _recipient_count(fields),
            "over_2000": length > 2000,
        },
    )


def run(input_path: Path, output_dir: Path) -> int:
    try:
        data = load_draft(input_path)
        fields = validate_draft(data)
        uri = build_mailto_uri(fields)
        write_success(uri, fields, output_dir)
    except ValueError as exc:
        message = str(exc)
        write_reject(output_dir, message)
        print(f"rejected: {message}", file=sys.stderr)
        return 1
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
        "meta": {"source": "mailto_build.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/mailto_build.json",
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
    parser = argparse.ArgumentParser(description="Build a mailto URI from draft.json")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to draft.json")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for mailto.txt, check.json, or reject.json",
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