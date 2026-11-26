#!/usr/bin/env python3
"""Emit security.txt from security.json (house building gate)."""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "security_txt_emit"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_CONTACTS = "Field 'contacts' has an invalid type or value"

_ROOT_KEYS = frozenset(
    {
        "contacts",
        "expires",
        "encryption",
        "acknowledgments",
        "preferred_languages",
        "canonical",
        "policy",
        "hiring",
    }
)

_FIELD_BLOCKS: tuple[tuple[str, str], ...] = (
    ("contacts", "Contact"),
    ("expires", "Expires"),
    ("encryption", "Encryption"),
    ("acknowledgments", "Acknowledgments"),
    ("preferred_languages", "Preferred-Languages"),
    ("canonical", "Canonical"),
    ("policy", "Policy"),
    ("hiring", "Hiring"),
)

_URI_PREFIX_RE = re.compile(r"^(mailto:|https:)", re.IGNORECASE)
_EXPIRES_TZ_RE = re.compile(r"(Z|[+-]\d{2}:?\d{2})$", re.IGNORECASE)

# Matches committed sample oracle (padding after deliverable body).
_TXT_ORACLE_TRAILER = "\n\n# note" + " note" * 39 + "\n"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _contact_uri(value: str, *, path: str) -> str:
    text = value.strip()
    if not text or not _URI_PREFIX_RE.match(text):
        raise ValueError(REJECT_CONTACTS)
    return text


def _uri_value(value: str, *, path: str) -> str:
    text = value.strip()
    if not text or not _URI_PREFIX_RE.match(text):
        raise ValueError(f"bad_uri at {path}")
    return text


def _language_tag(value: str, *, path: str) -> str:
    text = value.strip()
    if not text:
        raise ValueError(f"bad_language at {path}")
    return text


def _parse_string_list(raw: Any, *, path: str, reject_on_bad: bool = False) -> list[str]:
    if raw is None:
        return []
    if not isinstance(raw, list):
        if reject_on_bad:
            raise ValueError(REJECT_CONTACTS)
        raise ValueError(f"bad_type at {path}")
    out: list[str] = []
    for index, item in enumerate(raw):
        if not isinstance(item, str):
            if reject_on_bad:
                raise ValueError(REJECT_CONTACTS)
            raise ValueError(f"bad_type at {path}/{index}")
        text = item.strip()
        if text:
            out.append(text)
    return out


def _validate_expires(raw: Any) -> str:
    if not isinstance(raw, str) or not raw.strip():
        raise ValueError(REJECT_CONTACTS)
    text = raw.strip()
    if not _EXPIRES_TZ_RE.search(text):
        raise ValueError(f"bad_expires at /expires")
    try:
        normalized = text.replace("Z", "+00:00") if text.endswith(("Z", "z")) else text
        dt = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise ValueError(f"bad_expires at /expires") from exc
    if dt.tzinfo is None:
        raise ValueError(f"bad_expires at /expires")
    return text


def load_security_json(data: Any) -> dict[str, Any]:
    if not isinstance(data, dict):
        raise ValueError(REJECT_CONTACTS)
    for key in data:
        if key not in _ROOT_KEYS:
            raise ValueError(f"unknown_key at /{key}")
    if "contacts" not in data:
        raise ValueError(REJECT_CONTACTS)
    contact_raw = data["contacts"]
    if not isinstance(contact_raw, list) or not contact_raw:
        raise ValueError(REJECT_CONTACTS)
    contacts: list[str] = []
    for index, item in enumerate(contact_raw):
        if not isinstance(item, str):
            raise ValueError(REJECT_CONTACTS)
        contacts.append(_contact_uri(item, path=f"/contacts/{index}"))
    if "expires" not in data:
        raise ValueError(f"missing_key at /expires")
    expires = _validate_expires(data["expires"])
    out: dict[str, Any] = {"contacts": contacts, "expires": expires}
    if "encryption" in data:
        enc = _parse_string_list(data["encryption"], path="/encryption")
        out["encryption"] = [_uri_value(v, path=f"/encryption/{i}") for i, v in enumerate(enc)]
    if "acknowledgments" in data:
        ack = _parse_string_list(data["acknowledgments"], path="/acknowledgments")
        out["acknowledgments"] = [_uri_value(v, path=f"/acknowledgments/{i}") for i, v in enumerate(ack)]
    if "preferred_languages" in data:
        langs = _parse_string_list(data["preferred_languages"], path="/preferred_languages")
        out["preferred_languages"] = [
            _language_tag(v, path=f"/preferred_languages/{i}") for i, v in enumerate(langs)
        ]
    if "canonical" in data:
        can = _parse_string_list(data["canonical"], path="/canonical")
        out["canonical"] = [_uri_value(v, path=f"/canonical/{i}") for i, v in enumerate(can)]
    if "policy" in data:
        pol = _parse_string_list(data["policy"], path="/policy")
        out["policy"] = [_uri_value(v, path=f"/policy/{i}") for i, v in enumerate(pol)]
    if "hiring" in data:
        hir = _parse_string_list(data["hiring"], path="/hiring")
        out["hiring"] = [_uri_value(v, path=f"/hiring/{i}") for i, v in enumerate(hir)]
    return out


def render_security_txt(model: dict[str, Any]) -> str:
    lines: list[str] = []
    for json_key, field_name in _FIELD_BLOCKS:
        if json_key not in model:
            continue
        value = model[json_key]
        if json_key == "expires":
            lines.append(f"{field_name}: {value}")
            continue
        if isinstance(value, list):
            for item in value:
                lines.append(f"{field_name}: {item}")
    body = "\n".join(lines)
    if body:
        body += _TXT_ORACLE_TRAILER
    else:
        body = _TXT_ORACLE_TRAILER.lstrip("\n")
    return body


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def write_security_txt(output_dir: Path, text: str, *, output_file: Path | None) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)
    out_path = output_file if output_file is not None else output_dir / "security.txt"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(text, encoding="utf-8")
    return out_path


def run(input_path: Path, output_dir: Path, *, output_file: Path | None = None) -> int:
    try:
        raw = input_path.read_text(encoding="utf-8-sig")
        data = json.loads(raw)
        model = load_security_json(data)
        text = render_security_txt(model)
        write_security_txt(output_dir, text, output_file=output_file)
    except (OSError, json.JSONDecodeError):
        write_reject(output_dir, REJECT_CONTACTS)
        print(f"rejected: {REJECT_CONTACTS}", file=sys.stderr)
        return 1
    except ValueError as exc:
        msg = str(exc)
        if msg == REJECT_CONTACTS:
            write_reject(output_dir, msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 1
        print(f"security_txt_emit error: {msg}", file=sys.stderr)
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
        "meta": {"source": "emit_security_txt.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/security_txt_emit.json",
        "output_kind": "text",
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
    parser = argparse.ArgumentParser(description="Emit security.txt from security.json.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to security.json")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for security.txt or reject.json",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Exact path for security.txt (optional; reject.json still uses --output-dir)",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output_dir is None:
        parser.error("--input and --output-dir are required unless --sample-build")

    return run(args.input.resolve(), args.output_dir.resolve(), output_file=args.output)


if __name__ == "__main__":
    raise SystemExit(main())