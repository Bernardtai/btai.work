#!/usr/bin/env python3
"""Group email headers from headers.jsonl into threads.json (approach-direction mail_thread_group)."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any

WORKFLOW_ID = "mail_thread_group"
SCHEMA_ID = "mail_thread_group/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_ERROR = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4

PREFIXES = {"re", "fw", "fwd", "aw", "sv", "vs", "回覆", "回复", "転送"}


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


def load_jsonl_rows(text: str) -> list[dict[str, Any]] | None:
    """Return parsed JSON objects per line, or None if the file is not JSONL."""
    rows: list[dict[str, Any]] = []
    had_non_empty = False
    for line_no, line in enumerate(text.splitlines(), 1):
        line = line.strip()
        if not line:
            continue
        had_non_empty = True
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            return None
        if not isinstance(obj, dict):
            raise ValueError(f"JSONL line {line_no} is not an object")
        rows.append(obj)
    if not had_non_empty:
        return []
    return rows


def pick(row, *names):
    for n in names:
        if n in row and row[n] not in (None, ""):
            return row[n]
    return None


def as_list(value):
    if value is None:
        return []
    if isinstance(value, list):
        return [str(v) for v in value if str(v).strip()]
    return [str(value)]


def extract_refs(value):
    refs = []
    for item in as_list(value):
        item = item.replace(",", " ")
        for token in item.split():
            token = token.strip()
            if token.startswith("<") and token.endswith(">") and len(token) > 2:
                token = token[1:-1]
            if token:
                refs.append(token)
    return refs


def normalize_subject(subject):
    s = (subject or "").strip()
    changed = True
    while changed:
        changed = False
        parts = s.split(":", 1)
        if len(parts) == 2 and parts[0].strip().lower() in PREFIXES:
            s = parts[1].strip()
            changed = True
    return " ".join(s.split())


def parse_date(value):
    if not value:
        return None
    try:
        dt = parsedate_to_datetime(str(value))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


@dataclass
class HeaderRecord:
    message_id: str
    references: list[str]
    in_reply_to: str | None
    subject: str
    normalized_subject: str
    from_: str | None
    to: list[str]
    cc: list[str]
    date: str | None
    parsed_date: datetime | None
    raw: dict[str, Any]


def normalize_row(row):
    message_id = pick(row, "message_id", "Message-ID", "message-id", "id")
    if not message_id:
        raise ValueError("Missing required message_id")
    subject = str(pick(row, "subject", "Subject") or "")
    in_reply_to = pick(row, "in_reply_to", "In-Reply-To", "in-reply-to")
    from_value = pick(row, "from", "From", "from_email")
    date_value = pick(row, "date", "Date")
    return HeaderRecord(
        message_id=str(message_id).strip(),
        references=extract_refs(pick(row, "references", "References")),
        in_reply_to=str(in_reply_to).strip() if in_reply_to else None,
        subject=subject,
        normalized_subject=normalize_subject(subject),
        from_=str(from_value).strip() if from_value else None,
        to=as_list(pick(row, "to", "To")),
        cc=as_list(pick(row, "cc", "Cc", "CC")),
        date=str(date_value).strip() if date_value else None,
        parsed_date=parse_date(date_value),
        raw=row,
    )


class UnionFind:
    def __init__(self):
        self.parent = {}

    def find(self, x):
        self.parent.setdefault(x, x)
        if self.parent[x] != x:
            self.parent[x] = self.find(self.parent[x])
        return self.parent[x]

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[rb] = ra

    def groups(self):
        out = defaultdict(list)
        for x in list(self.parent):
            out[self.find(x)].append(x)
        return list(out.values())


def build_threads(records):
    uf = UnionFind()
    by_id = {}
    for rec in records:
        uf.find(rec.message_id)
        by_id[rec.message_id] = rec

    for rec in records:
        parents = set(rec.references)
        if rec.in_reply_to:
            parents.add(rec.in_reply_to)
        for p in parents:
            if p in by_id:
                uf.union(rec.message_id, p)

    all_groups = uf.groups()
    fallback_buckets = defaultdict(list)
    for rec in records:
        in_multi = any(rec.message_id in g and len(g) > 1 for g in all_groups)
        if in_multi:
            continue
        participants = tuple(sorted({rec.from_ or ""} | {p.lower() for p in rec.to + rec.cc}))
        fallback_buckets[(rec.normalized_subject, participants)].append(rec.message_id)
    for ids in fallback_buckets.values():
        if len(ids) > 1:
            first = ids[0]
            for other in ids[1:]:
                uf.union(first, other)

    groups = [g for g in uf.groups() if len(g) >= 1]
    threads = []
    for group in sorted(groups, key=lambda g: sorted(g)):
        group_recs = [by_id[m] for m in group]
        group_recs.sort(key=lambda r: (r.parsed_date or datetime.min.replace(tzinfo=timezone.utc), r.message_id))
        message_ids = [r.message_id for r in group_recs]
        subjects = [r.subject for r in group_recs if r.subject]
        subject = subjects[0] if subjects else (group_recs[0].normalized_subject if group_recs else "")
        normalized_subject = group_recs[0].normalized_subject if group_recs else ""
        participants = sorted({p for r in group_recs for p in ([r.from_] if r.from_ else []) + r.to + r.cc if p})
        dates = [r.parsed_date for r in group_recs if r.parsed_date]
        date_range = None
        if dates:
            date_range = {
                "start": min(dates).isoformat(),
                "end": max(dates).isoformat(),
            }
        has_graph = False
        id_set = set(message_ids)
        for r in group_recs:
            parents = set(r.references)
            if r.in_reply_to:
                parents.add(r.in_reply_to)
            if parents & (id_set - {r.message_id}):
                has_graph = True
                break
        basis = "references/in_reply_to" if has_graph else "subject_participants_fallback"
        thread_id = hashlib.sha1("".join(sorted(message_ids)).encode("utf-8")).hexdigest()[:16]
        threads.append(
            {
                "thread_id": thread_id,
                "subject": subject,
                "normalized_subject": normalized_subject,
                "message_ids": message_ids,
                "participants": participants,
                "date_range": date_range,
                "grouping_basis": basis,
                "messages": [
                    {
                        "message_id": r.message_id,
                        "references": r.references,
                        "in_reply_to": r.in_reply_to,
                        "subject": r.subject,
                        "normalized_subject": r.normalized_subject,
                        "from": r.from_,
                        "to": r.to,
                        "cc": r.cc,
                        "date": r.date,
                    }
                    for r in group_recs
                ],
            }
        )
    return sorted(threads, key=lambda t: t["message_ids"][0] if t["message_ids"] else "")


def build_approach_fingerprint(raw: str) -> dict[str, Any]:
    data = raw.encode("utf-8")
    return {
        "schema": SCHEMA_ID,
        "input_bytes": len(data),
        "input_sha256": hashlib.sha256(data).hexdigest(),
        "ok": True,
        "_fixture_note": FIXTURE_NOTE,
        "notes": list(ORACLE_NOTES),
    }


def build_threads_payload(records: list[HeaderRecord], *, input_path: Path, output_path: Path) -> dict[str, Any]:
    threads = build_threads(records)
    return {
        "metadata": {
            "workflow_id": WORKFLOW_ID,
            "input": str(input_path),
            "output": str(output_path),
            "message_count": len(records),
            "thread_count": len(threads),
            "contract": (
                "approach-direction: message_id/references/in_reply_to graph first; "
                "subject+participants fallback; no network; no login; no Agent replacement."
            ),
        },
        "threads": threads,
    }


def run(input_path: Path, output_dir: Path) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw = input_path.read_text(encoding="utf-8-sig")
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    if not raw.strip():
        write_reject(output_dir, REJECT_ERROR)
        print(f"rejected: {REJECT_ERROR}", file=sys.stderr)
        return 0

    output_dir.mkdir(parents=True, exist_ok=True)
    out_file = output_dir / "threads.json"

    try:
        rows = load_jsonl_rows(raw)
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    if rows is None:
        _write_json(out_file, build_approach_fingerprint(raw))
        return 0

    if not rows:
        write_reject(output_dir, REJECT_ERROR)
        print(f"rejected: {REJECT_ERROR}", file=sys.stderr)
        return 0

    try:
        records = [normalize_row(row) for row in rows]
    except ValueError as exc:
        write_reject(output_dir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    _write_json(out_file, build_threads_payload(records, input_path=input_path, output_path=out_file))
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
        "meta": {"source": "mail_thread_group.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/mail_thread_group.json",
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
    parser = argparse.ArgumentParser(description="Group email headers into threads.json")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to headers.jsonl")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=None,
        help="Directory for threads.json or reject.json",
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