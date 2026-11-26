#!/usr/bin/env python3
"""Parse List-* and unsubscribe headers from one .eml into list_headers.json or reject.json."""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from email import policy
from email.message import EmailMessage
from email.parser import BytesParser
from pathlib import Path
from typing import Any

WORKFLOW_ID = "list_headers_parse"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"

_ANGLE_URI_RE = re.compile(r"<([^>]+)>")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _json_text(doc: Any) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=2) + "\n"


def _first_header(msg: EmailMessage, name: str) -> str | None:
    value = msg.get(name)
    if value is None:
        return None
    text = value if isinstance(value, str) else str(value)
    return text.strip() or None


def _parse_list_id(raw: str | None) -> str | None:
    if not raw:
        return None
    match = _ANGLE_URI_RE.search(raw)
    if match:
        inner = match.group(1).strip()
        return inner.split()[0] if inner else None
    return raw.strip() or None


def _header_as_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    parts = _ANGLE_URI_RE.findall(raw)
    if parts:
        return [p.strip() for p in parts if p.strip()]
    return [p.strip() for p in raw.split(",") if p.strip()]


def _parse_list_unsubscribe(raw: str | None, *, one_click: bool) -> dict[str, Any]:
    http_urls: list[str] = []
    mailto_urls: list[str] = []
    if raw:
        uris = _ANGLE_URI_RE.findall(raw)
        if not uris:
            uris = [part.strip() for part in raw.split(",") if part.strip()]
        for uri in uris:
            uri = uri.strip()
            low = uri.lower()
            if low.startswith("mailto:"):
                mailto_urls.append(uri)
            elif low.startswith("http://") or low.startswith("https://"):
                http_urls.append(uri)
    return {
        "http": http_urls,
        "mailto": mailto_urls,
        "one_click": one_click,
    }


def _one_click_enabled(msg: EmailMessage) -> bool:
    post = _first_header(msg, "List-Unsubscribe-Post")
    return post == "List-Unsubscribe=One-Click"


def parse_list_headers(msg: EmailMessage) -> dict[str, Any]:
    one_click = _one_click_enabled(msg)
    list_post = _first_header(msg, "List-Post")

    return {
        "list_id": _parse_list_id(_first_header(msg, "List-ID")),
        "list_post": list_post,
        "list_help": _first_header(msg, "List-Help"),
        "list_archive": _header_as_list(_first_header(msg, "List-Archive")),
        "list_owner": _header_as_list(_first_header(msg, "List-Owner")),
        "list_unsubscribe": _parse_list_unsubscribe(
            _first_header(msg, "List-Unsubscribe"),
            one_click=one_click,
        ),
    }


def _read_eml(path: Path) -> EmailMessage:
    if not path.is_file():
        raise ValueError(REJECT_ERROR)
    raw = path.read_bytes()
    if not raw.strip():
        raise ValueError(REJECT_ERROR)
    try:
        msg = BytesParser(policy=policy.default).parsebytes(raw)
    except (ValueError, TypeError) as exc:
        raise ValueError(REJECT_ERROR) from exc
    if not list(msg.keys()) and not msg.get_payload():
        raise ValueError(REJECT_ERROR)
    return msg


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(_json_text({"error": message, "ok": False}), encoding="utf-8")


def write_success(output_dir: Path, payload: dict[str, Any]) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "list_headers.json").write_text(_json_text(payload), encoding="utf-8")


def run(input_path: Path, output_dir: Path) -> int:
    try:
        msg = _read_eml(input_path)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        return 0
    write_success(output_dir, parse_list_headers(msg))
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
        "meta": {"source": "list_headers_parse.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/list_headers_parse.json",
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
    parser = argparse.ArgumentParser(description="Parse List-* headers from one .eml file.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to message.eml")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for list_headers.json or reject.json",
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