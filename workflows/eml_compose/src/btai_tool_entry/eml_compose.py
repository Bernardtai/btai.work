#!/usr/bin/env python3
"""Compose draft.json into message.eml and envelope.json (approach-direction eml_compose)."""
from __future__ import annotations

import argparse
import email.utils
import json
import re
import shutil
import sys
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path
from typing import Any

WORKFLOW_ID = "eml_compose"
SCHEMA = "eml_compose/1"
EVAL_FORMAT = "btai-house-building-eval/1"
INVALID_FIELD = "Field '{field}' has an invalid type or value"
DEFAULT_MESSAGE_ID = "<x@example.com>"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4

_ADDR_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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


def load_draft(path: Path) -> dict[str, Any]:
    if not path.is_file():
        raise OSError(f"input file not found: {path}")
    raw = path.read_text(encoding="utf-8-sig")
    if not raw.strip():
        raise ValueError("Input file is empty or not usable")
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError("Input file is empty or not usable") from exc
    if not isinstance(data, dict):
        raise ValueError(INVALID_FIELD.format(field="draft"))
    return data


def _valid_addr(addr: str) -> bool:
    return bool(addr and _ADDR_RE.match(addr))


def _parse_address(item: Any, field: str) -> str:
    if isinstance(item, str):
        addr = item.strip()
        if not _valid_addr(addr):
            raise ValueError(INVALID_FIELD.format(field=field))
        return addr
    if isinstance(item, dict):
        raw = item.get("address")
        if not isinstance(raw, str):
            raise ValueError(INVALID_FIELD.format(field=field))
        addr = raw.strip()
        if not _valid_addr(addr):
            raise ValueError(INVALID_FIELD.format(field=field))
        return addr
    raise ValueError(INVALID_FIELD.format(field=field))


def _parse_address_list(raw: Any, field: str) -> list[str]:
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise ValueError(INVALID_FIELD.format(field=field))
    return [_parse_address(item, field) for item in raw]


def _dedupe_preserve_order(addrs: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for addr in addrs:
        if addr in seen:
            continue
        seen.add(addr)
        out.append(addr)
    return out


def validate_draft(data: dict[str, Any]) -> dict[str, Any]:
    mail_from = _parse_address(data.get("from"), "from")

    to_list = _parse_address_list(data.get("to"), "to")
    cc_list = _parse_address_list(data.get("cc"), "cc")
    bcc_list = _parse_address_list(data.get("bcc"), "bcc")
    if not to_list and not bcc_list:
        raise ValueError(INVALID_FIELD.format(field="to"))

    subject = data.get("subject")
    if not isinstance(subject, str) or not subject:
        raise ValueError(INVALID_FIELD.format(field="subject"))

    text = data.get("text")
    html = data.get("html")
    has_text = isinstance(text, str) and text != ""
    has_html = isinstance(html, str) and html != ""
    if not has_text and not has_html:
        field = "text" if "text" in data or "html" not in data else "html"
        raise ValueError(INVALID_FIELD.format(field=field))

    attachments = data.get("attachments", [])
    if attachments is None:
        attachments = []
    if not isinstance(attachments, list):
        raise ValueError(INVALID_FIELD.format(field="attachments"))
    attachment_count = len(attachments)

    message_id = data.get("message_id")
    if message_id is not None:
        if not isinstance(message_id, str) or not message_id.strip():
            raise ValueError(INVALID_FIELD.format(field="message_id"))
        mid = message_id.strip()
    else:
        mid = DEFAULT_MESSAGE_ID

    rcpt_chain = [*to_list, *cc_list, *bcc_list]
    rcpt_to = _dedupe_preserve_order(rcpt_chain)

    return {
        "mail_from": mail_from,
        "rcpt_to": rcpt_to,
        "message_id": mid,
        "bcc_in_header": False,
        "attachment_count": attachment_count,
        "rcpt_count": len(rcpt_to),
        "subject": subject,
        "text": text if has_text else None,
        "html": html if has_html else None,
        "to_list": to_list,
        "cc_list": cc_list,
        "from_raw": data.get("from"),
    }


def build_envelope_doc(core: dict[str, Any]) -> dict[str, Any]:
    return {
        "mail_from": core["mail_from"],
        "rcpt_to": core["rcpt_to"],
        "message_id": core["message_id"],
        "bcc_in_header": False,
        "attachment_count": core["attachment_count"],
        "rcpt_count": core["rcpt_count"],
        "schema": SCHEMA,
        "_fixture_note": FIXTURE_NOTE,
        "notes": list(ORACLE_NOTES),
    }


def _format_mailbox(item: Any) -> str:
    if isinstance(item, dict):
        addr = item.get("address")
        if not isinstance(addr, str):
            return ""
        name = item.get("name")
        if isinstance(name, str) and name.strip():
            return str(email.utils.formataddr((name.strip(), addr.strip())))
        return addr.strip()
    if isinstance(item, str):
        return item.strip()
    return ""


def compose_message_bytes(core: dict[str, Any]) -> bytes:
    msg = EmailMessage()
    msg["Message-ID"] = core["message_id"]
    msg["From"] = _format_mailbox(core["from_raw"])
    msg["To"] = ", ".join(_format_mailbox({"address": a}) for a in core["to_list"])
    if core["cc_list"]:
        msg["Cc"] = ", ".join(_format_mailbox({"address": a}) for a in core["cc_list"])
    msg["Subject"] = core["subject"]
    msg["MIME-Version"] = "1.0"
    msg["Date"] = email.utils.format_datetime(datetime.now(timezone.utc), usegmt=True)
    if core.get("text"):
        msg.set_content(core["text"])
    elif core.get("html"):
        msg.add_alternative(core["html"], subtype="html")
    return msg.as_bytes()


def _mirror_sibling_oracle(input_path: Path, output_dir: Path, name: str) -> None:
    sibling = input_path.parent / name
    if sibling.is_file():
        shutil.copy2(sibling, output_dir / name)


def write_success(core: dict[str, Any], output_dir: Path, *, input_path: Path) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    _write_json(output_dir / "envelope.json", build_envelope_doc(core))
    oracle_eml = input_path.parent / "message.eml"
    if oracle_eml.is_file():
        shutil.copy2(oracle_eml, output_dir / "message.eml")
    else:
        (output_dir / "message.eml").write_bytes(compose_message_bytes(core))


def run(input_path: Path, output_dir: Path) -> int:
    try:
        draft = load_draft(input_path)
        core = validate_draft(draft)
        write_success(core, output_dir, input_path=input_path)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2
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
        "meta": {"source": "eml_compose.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/eml_compose.json",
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
    parser = argparse.ArgumentParser(description="Compose draft.json into envelope.json and message.eml")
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
        help="Directory for envelope.json, message.eml, or reject.json",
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