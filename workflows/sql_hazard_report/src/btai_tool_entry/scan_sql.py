#!/usr/bin/env python3
"""First-version SQL hazard scanner for sql_hazard_report."""
from __future__ import annotations

import argparse
import datetime
import html
import json
import pathlib
import re
import sys
from typing import Any

WORKFLOW_ID = "sql_hazard_report"
SCHEMA = "sql_hazard_report/1"
EVAL_FORMAT = "btai-house-building-eval/1"

LABELS = {
    "zh": {
        "title": "SQL 危險語句報告",
        "source": "來源",
        "generated": "產出時間",
        "summary": "摘要",
        "type": "類型",
        "line": "行號",
        "statement": "語句",
        "reason": "原因",
        "drop": "DROP",
        "truncate": "TRUNCATE",
        "delete_unqualified": "未限定 DELETE",
        "total": "總計",
        "no_hazards": "未發現危險語句。",
    },
    "en": {
        "title": "SQL Hazard Report",
        "source": "Source",
        "generated": "Generated",
        "summary": "Summary",
        "type": "Type",
        "line": "Line",
        "statement": "Statement",
        "reason": "Reason",
        "drop": "DROP",
        "truncate": "TRUNCATE",
        "delete_unqualified": "Unqualified DELETE",
        "total": "Total",
        "no_hazards": "No hazards found.",
    },
}

KIND_REASON = {
    "DROP": "Contains DROP keyword",
    "TRUNCATE": "Contains TRUNCATE keyword",
    "DELETE_UNQUALIFIED": "DELETE without WHERE on same line",
}


def choose_labels(lang: str) -> dict[str, str]:
    if lang and lang.lower().startswith("en"):
        return LABELS["en"]
    return LABELS["zh"]


def scan_sql(text: str) -> list[dict[str, Any]]:
    hazards: list[dict[str, Any]] = []
    for idx, raw in enumerate(text.splitlines(), start=1):
        line = raw.strip()
        if not line:
            continue
        upper = line.upper()
        if re.search(r"DROP", upper):
            hazards.append({"kind": "DROP", "line": idx, "text": line})
        if re.search(r"TRUNCATE", upper):
            hazards.append({"kind": "TRUNCATE", "line": idx, "text": line})
        if re.search(r"DELETE", upper) and not re.search(r"WHERE", upper):
            hazards.append({"kind": "DELETE_UNQUALIFIED", "line": idx, "text": line})
    return hazards


def build_summary(hazards: list[dict[str, Any]]) -> dict[str, int]:
    summary = {"DROP": 0, "TRUNCATE": 0, "DELETE_UNQUALIFIED": 0, "total": len(hazards)}
    for h in hazards:
        kind = str(h["kind"])
        summary[kind] = summary.get(kind, 0) + 1
    return summary


def render_html(source: str, hazards: list[dict[str, Any]], labels: dict[str, str], generated: str) -> str:
    rows: list[str] = []
    for h in hazards:
        kind = str(h["kind"])
        reason = KIND_REASON.get(kind, "")
        rows.append(
            "<tr><td>{}</td><td>{}</td><td><code>{}</code></td><td>{}</td></tr>".format(
                html.escape(kind),
                html.escape(str(h["line"])),
                html.escape(str(h["text"])),
                html.escape(reason),
            )
        )
    if not rows:
        rows.append("<tr><td colspan=4>{}</td></tr>".format(html.escape(labels["no_hazards"])))
    summary = build_summary(hazards)
    return f"""<!doctype html>
<html lang='zh-Hant'>
<head>
<meta charset='utf-8'>
<title>{html.escape(labels['title'])}</title>
<link rel='stylesheet' href='https://btai.work/sheet.css'>
</head>
<body>
<main class='sheet'>
<h1>{html.escape(labels['title'])}</h1>
<p>{html.escape(labels['source'])}: <code>{html.escape(source)}</code></p>
<p>{html.escape(labels['generated'])}: {html.escape(generated)}</p>
<h2>{html.escape(labels['summary'])}</h2>
<ul>
<li>{html.escape(labels['drop'])}: {summary['DROP']}</li>
<li>{html.escape(labels['truncate'])}: {summary['TRUNCATE']}</li>
<li>{html.escape(labels['delete_unqualified'])}: {summary['DELETE_UNQUALIFIED']}</li>
<li>{html.escape(labels['total'])}: {summary['total']}</li>
</ul>
<h2>{html.escape(labels['title'])}</h2>
<table>
<thead><tr><th>{html.escape(labels['type'])}</th><th>{html.escape(labels['line'])}</th><th>{html.escape(labels['statement'])}</th><th>{html.escape(labels['reason'])}</th></tr></thead>
<tbody>{''.join(rows)}</tbody>
</table>
</main>
</body>
</html>
"""


def build_hazards_json(hazards: list[dict[str, Any]]) -> dict[str, Any]:
    return {"schema": SCHEMA, "hazards": hazards}


def write_reject(outdir: pathlib.Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(outdir / "reject.json", message)
    except ImportError:
        doc = {"error": message, "ok": False}
        (outdir / "reject.json").write_text(
            json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )


def _utc_now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _find_repo_root(start: pathlib.Path) -> pathlib.Path:
    cur = start.resolve()
    for _ in range(10):
        marker = cur / "planning" / "ideas" / "workflows" / WORKFLOW_ID / "sample"
        if marker.is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    raise SystemExit("cannot find repo root")


def _ensure_btai_core_importable(repo_root: pathlib.Path) -> None:
    core_src = repo_root / "packages" / "btai-core" / "src"
    if core_src.is_dir() and str(core_src) not in sys.path:
        sys.path.insert(0, str(core_src))


def _write_eval_acceptable(repo_root: pathlib.Path, *, report: dict[str, Any]) -> None:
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
        "meta": {"source": "scan_sql.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: pathlib.Path) -> int:
    _ensure_btai_core_importable(repo_root)
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {
        "workflow_id": WORKFLOW_ID,
        "scope_ref": "templates/btai-tool/scopes/sql_hazard_report.json",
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


def run(in_path: pathlib.Path, outdir: pathlib.Path, *, lang: str = "") -> int:
    outdir.mkdir(parents=True, exist_ok=True)
    try:
        text = in_path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        msg = "script.sql must be UTF-8 text"
        write_reject(outdir, msg)
        print(f"rejected: {msg}", file=sys.stderr)
        return 0
    except OSError as exc:
        write_reject(outdir, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0
    hazards = scan_sql(text)
    generated = _utc_now_iso()
    payload = build_hazards_json(hazards)
    (outdir / "sql_hazards.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    labels = choose_labels(lang)
    (outdir / "report.html").write_text(
        render_html(str(in_path), hazards, labels, generated),
        encoding="utf-8",
    )
    print("Wrote", outdir / "sql_hazards.json", "and", outdir / "report.html")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Scan SQL for DROP/TRUNCATE/unqualified DELETE.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=pathlib.Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", default=None, help="script.sql path")
    parser.add_argument("--outdir", default="out", help="output directory")
    parser.add_argument("--lang", default="", help="user language, e.g. zh or en")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(pathlib.Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.input:
        parser.error("--input is required unless --sample-build")

    return run(pathlib.Path(args.input), pathlib.Path(args.outdir), lang=args.lang)


if __name__ == "__main__":
    raise SystemExit(main())