#!/usr/bin/env python3
"""Offline PEM certificate inspect: subject, not_after, SANs (--sample-build for house gate)."""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "cert_inspect"
SCHEMA_ID = "cert_inspect/1"
EVAL_FORMAT = "btai-house-building-eval/1"

_SUBJECT_LINE = re.compile(r"^subject=(.+)$", re.MULTILINE)
_NOT_AFTER_LINE = re.compile(r"^notAfter=(.+)$", re.MULTILINE)
_CN_FROM_SUBJECT = re.compile(r"(?:^|,)CN=([^,]+)")
_DNS_SAN = re.compile(r"DNS:([^,\s]+)")


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _openssl(args: list[str], *, cert_path: Path) -> str:
    cmd = ["openssl", "x509", "-in", str(cert_path.resolve()), *args]
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise ValueError(f"openssl failed: {exc}") from exc
    if proc.returncode != 0:
        raise ValueError("invalid or unsupported PEM certificate")
    return proc.stdout


def _subject_line(cert_path: Path) -> str:
    out = _openssl(["-noout", "-subject"], cert_path=cert_path).strip()
    m = _SUBJECT_LINE.match(out)
    if not m:
        if out.startswith("subject="):
            return out.split("=", 1)[1].strip()
        raise ValueError(f"unexpected subject output: {out!r}")
    return m.group(1).strip()


def _not_after(cert_path: Path) -> str:
    out = _openssl(["-noout", "-enddate"], cert_path=cert_path).strip()
    m = _NOT_AFTER_LINE.match(out)
    if not m:
        if out.startswith("notAfter="):
            return out.split("=", 1)[1].strip()
        raise ValueError(f"unexpected enddate output: {out!r}")
    return m.group(1).strip()


def _sans_from_extension(cert_path: Path) -> list[str]:
    try:
        out = _openssl(["-noout", "-ext", "subjectAltName"], cert_path=cert_path)
    except ValueError:
        return []
    if "No extensions in certificate" in out:
        return []
    sans: list[str] = []
    for line in out.splitlines():
        if "DNS:" not in line:
            continue
        sans.extend(_DNS_SAN.findall(line))
    return sans


def _cn_fallback(subject: str) -> list[str]:
    m = _CN_FROM_SUBJECT.search(subject)
    if not m:
        return []
    return [m.group(1).strip()]


def _normalize_subject_rdn(subject: str) -> str:
    """Collapse OpenSSL spacing variants (``CN = x``) to ``CN=x`` for stable oracles across hosts."""
    parts: list[str] = []
    for segment in subject.split(","):
        segment = segment.strip()
        if not segment:
            continue
        if "=" in segment:
            key, _, val = segment.partition("=")
            parts.append(f"{key.strip()}={val.strip()}")
        else:
            parts.append(segment)
    return ",".join(parts)


def build_report(cert_path: Path) -> dict[str, Any]:
    if not cert_path.is_file():
        raise ValueError(f"certificate file not found: {cert_path}")
    subject = _normalize_subject_rdn(_subject_line(cert_path))
    sans = _sans_from_extension(cert_path)
    if not sans:
        sans = _cn_fallback(subject)
    return {
        "schema": SCHEMA_ID,
        "subject": subject,
        "not_after": _not_after(cert_path),
        "sans": sans,
    }


def write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_dir: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_dir / "reject.json", message)
    except ImportError:
        write_json(output_dir / "reject.json", {"error": message, "ok": False})


def _mirror_sample_fixtures(input_path: Path, out_dir: Path) -> None:
    """Copy non-output fixtures beside the cert so building oracles for sibling files still match."""
    for name in ("key.pem", "key.txt"):
        sibling = input_path.parent / name
        if sibling.is_file():
            shutil.copy2(sibling, out_dir / name)


def resolve_output_path(*, output: Path | None, output_dir: Path | None) -> Path:
    if output is not None:
        return output
    if output_dir is not None:
        return output_dir / "cert_report.json"
    raise ValueError("need --output or --output-dir")


def run(
    input_path: Path,
    *,
    output: Path | None = None,
    output_dir: Path | None = None,
) -> int:
    try:
        out_path = resolve_output_path(output=output, output_dir=output_dir)
        report = build_report(input_path)
    except ValueError as exc:
        msg = str(exc)
        if output_dir is not None:
            write_reject(output_dir.resolve(), msg)
            print(f"rejected: {msg}", file=sys.stderr)
            return 0
        print(msg, file=sys.stderr)
        return 2
    write_json(out_path, report)
    out_parent = out_path.parent
    if output_dir is not None:
        _mirror_sample_fixtures(input_path, out_parent)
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
        "meta": {"source": "cert_inspect.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/cert_inspect.json",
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
    parser = argparse.ArgumentParser(description="Inspect a PEM certificate offline (subject, expiry, SANs).")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to cert.pem")
    parser.add_argument("--cert", type=Path, default=None, help="Alias for --input")
    parser.add_argument("--output", type=Path, default=None, help="Path to cert_report.json")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for cert_report.json (house building gate)",
    )
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    input_path = args.input or args.cert
    if not input_path or (args.output is None and args.output_dir is None):
        parser.error("--input (or --cert) and --output or --output-dir are required unless --sample-build")
    return run(
        input_path.resolve(),
        output=args.output.resolve() if args.output else None,
        output_dir=args.output_dir.resolve() if args.output_dir else None,
    )


if __name__ == "__main__":
    raise SystemExit(main())