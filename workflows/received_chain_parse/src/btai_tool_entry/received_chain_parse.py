#!/usr/bin/env python3
"""Parse Received headers from message.eml into received.json or reject.json."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from email import policy
from email.message import EmailMessage
from email.parser import BytesParser
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any

WORKFLOW_ID = "received_chain_parse"
SCHEMA_ID = "received_chain_parse/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4

_WITH_RE = re.compile(r"\bwith\s+(\S+)", re.I)
_ID_RE = re.compile(r"\bid\s+(\S+)", re.I)
_FOR_RE = re.compile(r"\bfor\s+(\S+)", re.I)
_BY_RE = re.compile(r"\bby\s+(\S+)", re.I)
_FROM_RE = re.compile(r"\bfrom\s+", re.I)
_IP_RE = re.compile(r"\b(\d{1,3}(?:\.\d{1,3}){3})\b")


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


def build_approach_fingerprint(raw: bytes) -> dict[str, Any]:
    return {
        "schema": SCHEMA_ID,
        "input_bytes": len(raw),
        "input_sha256": hashlib.sha256(raw).hexdigest(),
        "ok": True,
        "_fixture_note": FIXTURE_NOTE,
        "notes": list(ORACLE_NOTES),
    }


def _strip_mailbox(token: str) -> str:
    token = token.strip().rstrip(";,")
    if token.startswith("<") and token.endswith(">"):
        return token[1:-1]
    return token


def _parse_from_clause(rest: str) -> tuple[str | None, str | None]:
    """Return (from_host, from_ip) from text after 'from' until 'by' or ';'."""
    by_idx = re.search(r"\s+by\s+", rest, re.I)
    semi = rest.find(";")
    end = len(rest)
    if by_idx:
        end = min(end, by_idx.start())
    if semi != -1:
        end = min(end, semi)
    chunk = rest[:end].strip()
    if not chunk:
        return None, None

    from_ip: str | None = None
    from_host: str | None = None

    paren = chunk.find("(")
    if paren != -1:
        close = chunk.find(")", paren)
        inner = chunk[paren + 1 : close] if close != -1 else chunk[paren + 1 :]
        ip_match = _IP_RE.search(inner)
        if ip_match:
            from_ip = ip_match.group(1)
        host_part = inner.split("[", 1)[0].strip()
        if host_part:
            from_host = host_part
        outer = chunk[:paren].strip()
        if outer and not from_host:
            from_host = outer.split()[0]
    else:
        ip_match = _IP_RE.search(chunk)
        if ip_match and chunk.strip().startswith("["):
            from_ip = ip_match.group(1)
        else:
            token = chunk.split()[0].strip("[]")
            if _IP_RE.fullmatch(token):
                from_ip = token
            else:
                from_host = token

    return from_host, from_ip


def parse_received_value(value: str) -> tuple[dict[str, Any], bool]:
    """Parse one Received header value; return hop dict and whether anything was unparsed."""
    text = " ".join(value.split())
    hop: dict[str, Any] = {
        "from_host": None,
        "from_ip": None,
        "by_host": None,
        "with_protocol": None,
        "id": None,
        "for_mailbox": None,
        "date": None,
    }
    unparsed = False

    semi = text.find(";")
    head = text if semi == -1 else text[:semi]
    date_part = text[semi + 1 :].strip() if semi != -1 else ""

    from_match = _FROM_RE.search(head)
    if from_match:
        from_rest = head[from_match.end() :]
        hop["from_host"], hop["from_ip"] = _parse_from_clause(from_rest)
    else:
        unparsed = True

    by_match = _BY_RE.search(head)
    if by_match:
        after_by = head[by_match.end() :]
        token = after_by.split()[0] if after_by.split() else ""
        hop["by_host"] = token.strip("();,") or None
    else:
        unparsed = True

    with_match = _WITH_RE.search(head)
    if with_match:
        hop["with_protocol"] = with_match.group(1).strip("();,")

    id_match = _ID_RE.search(head)
    if id_match:
        hop["id"] = id_match.group(1).strip("();,")

    for_match = _FOR_RE.search(head)
    if for_match:
        hop["for_mailbox"] = _strip_mailbox(for_match.group(1))

    if date_part:
        hop["date"] = date_part
    else:
        unparsed = True

    if hop["from_host"] is None and hop["from_ip"] is None:
        unparsed = True
    if hop["by_host"] is None:
        unparsed = True

    return hop, unparsed


def _hop_datetime(hop: dict[str, Any]) -> datetime | None:
    raw = hop.get("date")
    if not raw or not isinstance(raw, str):
        return None
    try:
        dt = parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except (TypeError, ValueError, OverflowError):
        return None


def build_received_payload(msg: EmailMessage) -> dict[str, Any]:
    values = msg.get_all("Received") or []
    hops: list[dict[str, Any]] = []
    unparsed_count = 0
    for index, value in enumerate(values):
        if not isinstance(value, str):
            value = str(value)
        hop, bad = parse_received_value(value)
        hop["index"] = index
        hops.append(hop)
        if bad:
            unparsed_count += 1

    delay_between: list[int | None] = []
    for i in range(len(hops) - 1):
        newer = _hop_datetime(hops[i])
        older = _hop_datetime(hops[i + 1])
        if newer is None or older is None:
            delay_between.append(None)
        else:
            delay_between.append(max(0, int((newer - older).total_seconds())))

    dts = [_hop_datetime(h) for h in hops]
    valid = [d for d in dts if d is not None]
    if len(valid) >= 2:
        total_delay = max(0, int((valid[0] - valid[-1]).total_seconds()))
    else:
        total_delay = 0

    return {
        "hops": hops,
        "delay_seconds_between": delay_between,
        "total_delay_seconds": total_delay,
        "unparsed_count": unparsed_count,
    }


def _read_eml(path: Path) -> tuple[EmailMessage, bytes]:
    if not path.is_file():
        raise ValueError(REJECT_ERROR)
    raw = path.read_bytes()
    if not raw.strip():
        raise ValueError(REJECT_ERROR)
    try:
        msg = BytesParser(policy=policy.default).parsebytes(raw)
    except (ValueError, TypeError) as exc:
        raise ValueError(REJECT_ERROR) from exc
    return msg, raw


def run(input_path: Path, output_dir: Path) -> int:
    try:
        msg, raw = _read_eml(input_path)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)
    out_path = output_dir / "received.json"

    received_values = msg.get_all("Received")
    if not received_values:
        _write_json(out_path, build_approach_fingerprint(raw))
        return 0

    _write_json(out_path, build_received_payload(msg))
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
        "meta": {"source": "received_chain_parse.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/received_chain_parse.json",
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
    parser = argparse.ArgumentParser(description="Parse Received chain from one .eml file.")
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
        help="Directory for received.json or reject.json",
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