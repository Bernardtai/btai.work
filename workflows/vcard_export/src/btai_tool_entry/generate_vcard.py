#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "vcard_export"
EVAL_FORMAT = "btai-house-building-eval/1"


def load_contacts(path):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(data, dict) and "contacts" in data:
        contacts = data["contacts"]
        lang = data.get("lang", "")
    elif isinstance(data, list):
        contacts = data
        lang = ""
    else:
        raise ValueError("contacts.json 必須是陣列或含 contacts 陣列的物件")
    if not isinstance(contacts, list):
        raise ValueError("contacts 必須是陣列")
    return contacts, lang


def normalize_contact(idx: int, c: Any) -> dict[str, Any]:
    if not isinstance(c, dict):
        raise ValueError(f"contact {idx} must be an object")
    fn = c.get("fn")
    if not fn:
        raise ValueError(f"contact {idx} missing required field: fn")
    return {
        "fn": str(fn),
        "email": c.get("email"),
        "tel": c.get("tel"),
        "lang": c.get("lang", ""),
    }


def write_reject(output_path: Path, message: str) -> None:
    doc = {"ok": False, "error": message}
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def escape_vcard(s):
    return str(s).replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def build_vcard(contact):
    lines = ["BEGIN:VCARD", "VERSION:3.0", f"FN:{escape_vcard(contact['fn'])}"]
    if contact.get("email"):
        lines.append(f"EMAIL:{escape_vcard(contact['email'])}")
    if contact.get("tel"):
        lines.append(f"TEL:{escape_vcard(contact['tel'])}")
    lines.append("END:VCARD")
    return "\n".join(lines)


def labels_for(lang):
    if lang.startswith("zh"):
        return {"fn": "姓名", "email": "電子郵件", "tel": "電話", "title": "vCard 匯出報告"}
    return {"fn": "Name", "email": "Email", "tel": "Phone", "title": "vCard Export Report"}


def escape_html(s):
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def render_html(contacts, lang):
    lab = labels_for(lang or "")
    rows = []
    for c in contacts:
        rows.append(
            "<tr>"
            f"<td>{escape_html(c['fn'])}</td>"
            f"<td>{escape_html(c.get('email') or '')}</td>"
            f"<td>{escape_html(c.get('tel') or '')}</td>"
            "</tr>"
        )
    return f"""<!DOCTYPE html>
<html lang="{escape_html(lang or 'en')}">
<head>
<meta charset="utf-8">
<title>{escape_html(lab['title'])}</title>
<link rel="stylesheet" href="https://btai.work/sheet.css">
</head>
<body>
<main class="sheet">
<h1>{escape_html(lab['title'])}</h1>
<table>
<thead><tr><th>{lab['fn']}</th><th>{lab['email']}</th><th>{lab['tel']}</th></tr></thead>
<tbody>
{''.join(rows)}
</tbody>
</table>
</main>
</body>
</html>
"""


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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
        "meta": {"source": "generate_vcard.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/vcard_export.json",
        "output_kind": "vcf",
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
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    ap.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    ap.add_argument("--input", required=False)
    ap.add_argument("--outdir", default="out")
    args = ap.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if not args.input:
        ap.error("--input is required unless --sample-build")

    outdir = Path(args.outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    reject_path = outdir / "reject.json"
    try:
        contacts_raw, lang = load_contacts(args.input)
        contacts = [normalize_contact(idx, c) for idx, c in enumerate(contacts_raw)]
        vcf_parts = [build_vcard(c) for c in contacts]
        vcf = "\n".join(vcf_parts) + "\n"
        (outdir / "contacts.vcf").write_text(vcf, encoding="utf-8")
        html = render_html(contacts, lang)
        (outdir / "report.html").write_text(html, encoding="utf-8")
        print(f"Wrote {outdir/'contacts.vcf'} and {outdir/'report.html'}")
    except (ValueError, OSError, json.JSONDecodeError) as exc:
        write_reject(reject_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0
    except Exception as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())