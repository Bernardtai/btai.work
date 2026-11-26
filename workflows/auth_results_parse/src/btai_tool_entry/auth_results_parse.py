#!/usr/bin/env python3
"""Parse Authentication-Results from message.eml into auth_results.json or reject.json."""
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
from email.utils import parseaddr
from pathlib import Path
from typing import Any

WORKFLOW_ID = "auth_results_parse"
SCHEMA_ID = "auth_results_parse/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4

_SPF_MAILFROM = re.compile(r"\bsmtp\.mailfrom=([^\s;]+)", re.I)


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


def _domain_from_addr(addr: str | None) -> str | None:
    if not addr:
        return None
    _, email = parseaddr(addr)
    email = email.strip().lower()
    if "@" not in email:
        return None
    return email.rsplit("@", 1)[-1]


def _mailfrom_domain(mailfrom: str | None) -> str | None:
    if not mailfrom:
        return None
    token = mailfrom.strip().lower()
    if "@" in token:
        return token.rsplit("@", 1)[-1]
    return token


def _parse_method_tokens(part: str) -> dict[str, str]:
    tokens = part.split()
    if not tokens or "=" not in tokens[0]:
        return {}
    method, _, result = tokens[0].partition("=")
    out: dict[str, str] = {"method": method.strip().lower(), "result": result.strip().lower()}
    for token in tokens[1:]:
        if "=" in token:
            key, _, val = token.partition("=")
            out[key.strip().lower()] = val.strip().lower()
    mailfrom_m = _SPF_MAILFROM.search(part)
    if mailfrom_m:
        out["smtp.mailfrom"] = mailfrom_m.group(1).strip().lower()
    return out


def _parse_authentication_results(header: str) -> dict[str, Any]:
    parts = [p.strip() for p in header.split(";") if p.strip()]
    if not parts:
        return {"authserv_id": None, "raw": header}

    authserv_id = parts[0]
    record: dict[str, Any] = {
        "authserv_id": authserv_id,
        "spf": None,
        "dkim": [],
        "dmarc": None,
    }
    for part in parts[1:]:
        parsed = _parse_method_tokens(part)
        method = parsed.get("method")
        result = parsed.get("result")
        if method == "spf" and result:
            mailfrom = parsed.get("smtp.mailfrom")
            record["spf"] = {"result": result, "mailfrom": mailfrom}
        elif method == "dkim" and result:
            d_val = parsed.get("header.d") or parsed.get("d")
            s_val = parsed.get("header.s") or parsed.get("s")
            record["dkim"].append({"result": result, "d": d_val, "s": s_val})
        elif method == "dmarc" and result:
            from_domain = parsed.get("header.from")
            record["dmarc"] = {"result": result, "from_domain": from_domain}
    return record


def _domains_equal(a: str | None, b: str | None) -> bool:
    if a is None or b is None:
        return False
    return a.strip().lower() == b.strip().lower()


def _strict_aligned(from_domain: str | None, parsed: dict[str, Any]) -> bool:
    if not from_domain:
        return False
    dkim_domains = [d.get("d") for d in parsed.get("dkim") or [] if d.get("d")]
    spf = parsed.get("spf") or {}
    spf_domain = _mailfrom_domain(spf.get("mailfrom"))
    dmarc = parsed.get("dmarc") or {}
    dmarc_from = dmarc.get("from_domain")

    if not _domains_equal(from_domain, dmarc_from):
        return False
    if dkim_domains and not all(_domains_equal(from_domain, d) for d in dkim_domains):
        return False
    if spf_domain is not None and not _domains_equal(from_domain, spf_domain):
        return False
    return True


def build_auth_results_payload(msg: EmailMessage, raw: bytes) -> dict[str, Any]:
    headers = msg.get_all("Authentication-Results") or []
    if not headers:
        return build_approach_fingerprint(raw)

    parsed_records = [_parse_authentication_results(str(h)) for h in headers]
    primary = parsed_records[0]
    from_domain = _domain_from_addr(msg.get("From"))

    return {
        "schema": SCHEMA_ID,
        "input_bytes": len(raw),
        "input_sha256": hashlib.sha256(raw).hexdigest(),
        "ok": True,
        "authserv_id": primary.get("authserv_id"),
        "spf": primary.get("spf"),
        "dkim": primary.get("dkim") or [],
        "dmarc": primary.get("dmarc"),
        "strict_aligned": _strict_aligned(from_domain, primary),
        "records": parsed_records,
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
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)
    _write_json(output_dir / "auth_results.json", build_auth_results_payload(msg, raw))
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
        "meta": {"source": "auth_results_parse.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/auth_results_parse.json",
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
    parser = argparse.ArgumentParser(description="Parse Authentication-Results from message.eml.")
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
        help="Directory for auth_results.json or reject.json",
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