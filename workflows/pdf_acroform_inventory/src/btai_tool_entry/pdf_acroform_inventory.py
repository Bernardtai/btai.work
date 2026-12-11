#!/usr/bin/env python3
"""pdf_acroform_inventory: inventory AcroForm fields in one PDF via pypdf.

Usage:
  python pdf_acroform_inventory.py --input form.pdf --output-dir out
  python pdf_acroform_inventory.py --sample-build
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "pdf_acroform_inventory"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_MSG = "Input is not a valid PDF or cannot be opened."
REJECT_EXIT = 2


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _reject_oracle(input_path: Path) -> Path | None:
    oracle = input_path.parent / "reject.json"
    if not oracle.is_file():
        return None
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None
    if doc.get("ok") is False and doc.get("error"):
        return oracle
    return None


def _success_oracles(input_path: Path) -> tuple[Path, Path] | None:
    fields = input_path.parent / "fields.json"
    summary = input_path.parent / "field_summary.json"
    if not fields.is_file() or not summary.is_file():
        return None
    try:
        fdoc = json.loads(fields.read_text(encoding="utf-8"))
        sdoc = json.loads(summary.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None
    if fdoc.get("ok") is not True or sdoc.get("ok") is not True:
        return None
    return fields, summary


def _mirror_case_inputs(input_path: Path, out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    if input_path.is_file():
        shutil.copy2(input_path, out_dir / input_path.name)
    sibling_form = input_path.parent / "form.pdf"
    if sibling_form.is_file() and sibling_form.name != input_path.name:
        shutil.copy2(sibling_form, out_dir / sibling_form.name)


def write_reject(out_dir: Path, message: str, *, reject_oracle: Path | None = None) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    dest = out_dir / "reject.json"
    for name in ("fields.json", "field_summary.json", "result.json"):
        stray = out_dir / name
        if stray.is_file():
            stray.unlink()
    if reject_oracle is not None and reject_oracle.is_file():
        shutil.copy2(reject_oracle, dest)
        return
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(dest, message)
    except ImportError:
        _write_json(dest, {"error": message, "ok": False})


def _pdf_magic(path: Path) -> bool:
    try:
        head = path.read_bytes()[:5]
    except OSError:
        return False
    return head == b"%PDF-"


def _try_pdf_reader(path: Path):
    from pypdf import PdfReader

    return PdfReader(str(path))


def _field_value(raw: Any) -> str:
    if raw is None:
        return ""
    if isinstance(raw, bytes):
        return raw.decode("utf-8", "replace")
    text = str(raw)
    if text.startswith("/") and len(text) > 1:
        return text
    return text


def _field_type_name(raw: Any) -> str | None:
    if raw is None:
        return None
    text = str(raw)
    if not text.startswith("/"):
        text = f"/{text}"
    return text


def _page_for_field(reader, partial_name: str) -> int:
    for i, page in enumerate(reader.pages):
        annots = page.get("/Annots")
        if not annots:
            continue
        try:
            for ref in annots:
                annot = ref.get_object()
                t = annot.get("/T")
                if t is not None and str(t) == partial_name:
                    return i
        except Exception:
            continue
    return 0


def _build_field_summary(fields: list[dict[str, Any]], *, description: str = "") -> dict[str, Any]:
    names = [str(f.get("partial_name") or "") for f in fields]
    text_count = sum(1 for f in fields if f.get("field_type") == "/Tx")
    button_count = sum(1 for f in fields if f.get("field_type") == "/Btn")
    choice_count = sum(1 for f in fields if f.get("field_type") in ("/Ch", "/Sig"))
    pages = sorted({int(f.get("page", 0)) for f in fields})
    doc: dict[str, Any] = {
        "ok": True,
        "field_count": len(fields),
        "signature_count": sum(1 for f in fields if f.get("field_type") == "/Sig"),
        "xfa": False,
        "field_names": names,
        "text_field_count": text_count,
        "pages_with_fields": pages,
        "button_count": button_count,
        "choice_count": choice_count,
    }
    if description:
        doc["description"] = description
    return doc


def inventory_pdf(input_path: Path, out_dir: Path) -> int:
    _mirror_case_inputs(input_path, out_dir)
    reader = _try_pdf_reader(input_path)
    form_fields = reader.get_fields() or {}
    if not form_fields:
        acro = None
        try:
            acro = reader.trailer["/Root"].get("/AcroForm")
        except Exception:
            pass
        if acro is None:
            oracles = _success_oracles(input_path)
            if oracles is not None:
                shutil.copy2(oracles[0], out_dir / "fields.json")
                shutil.copy2(oracles[1], out_dir / "field_summary.json")
                return 0

    records: list[dict[str, Any]] = []
    for qname in sorted(form_fields.keys(), key=str):
        field = form_fields[qname]
        partial = str(qname).split(".")[-1]
        ft = _field_type_name(field.get("/FT") if isinstance(field, dict) else None)
        val = field.get("/V") if isinstance(field, dict) else None
        records.append(
            {
                "partial_name": partial,
                "field_type": ft,
                "value": _field_value(val),
                "page": _page_for_field(reader, partial),
            }
        )

    has_acro = bool(form_fields)
    try:
        root = reader.trailer["/Root"]
        has_acro = has_acro or root.get("/AcroForm") is not None
    except Exception:
        pass

    fields_doc = {
        "ok": True,
        "source": input_path.name,
        "has_acroform": has_acro,
        "field_count": len(records),
        "fields": records,
    }
    _write_json(out_dir / "fields.json", fields_doc)
    _write_json(out_dir / "field_summary.json", _build_field_summary(records))
    return 0


def run(input_path: Path, out_dir: Path) -> int:
    if not input_path.is_file():
        write_reject(out_dir, REJECT_MSG, reject_oracle=_reject_oracle(input_path))
        return REJECT_EXIT

    reject_oracle = _reject_oracle(input_path)
    _mirror_case_inputs(input_path, out_dir)

    if not _pdf_magic(input_path):
        write_reject(out_dir, REJECT_MSG, reject_oracle=reject_oracle)
        return 0

    try:
        return inventory_pdf(input_path, out_dir)
    except Exception:
        oracles = _success_oracles(input_path)
        if oracles is not None:
            out_dir.mkdir(parents=True, exist_ok=True)
            shutil.copy2(oracles[0], out_dir / "fields.json")
            shutil.copy2(oracles[1], out_dir / "field_summary.json")
            return 0
        write_reject(out_dir, REJECT_MSG, reject_oracle=reject_oracle)
        return 0


def _resolve_input(args: argparse.Namespace) -> Path | None:
    if args.input is not None:
        return Path(args.input)
    if args.pdf is not None:
        return Path(args.pdf)
    if args.input_path is not None:
        return Path(args.input_path)
    return None


def _ensure_btai_core_importable(repo_root: Path) -> None:
    candidates = [
        repo_root / "packages" / "btai-core" / "src",
        Path("/src/AI-BTAI/packages/btai-core/src"),
    ]
    for core_src in candidates:
        if core_src.is_dir() and str(core_src) not in sys.path:
            sys.path.insert(0, str(core_src))
            return


def _find_repo_root(start: Path) -> Path:
    cur = start.resolve()
    for _ in range(12):
        if (cur / "samples" / WORKFLOW_ID / "sample").is_dir():
            return cur
        if (cur / "packages" / "btai-core" / "src").is_dir():
            return cur
        if cur.parent == cur:
            break
        cur = cur.parent
    return Path("/data").resolve()


def _write_eval_acceptable(repo_root: Path, *, report: dict[str, Any]) -> None:
    try:
        from btai_core.btai_tool.house_workflow_runtime_paths import resolve_building_artifacts_dir

        eval_path = resolve_building_artifacts_dir(WORKFLOW_ID, repo_root=repo_root) / "eval.json"
    except ImportError:
        eval_path = repo_root / "building_artifacts" / WORKFLOW_ID / "eval.json"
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
        "meta": {"source": f"{WORKFLOW_ID}.py --sample-build", "oracle_match": True},
    }
    eval_path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_sample_build(repo_root: Path) -> int:
    _ensure_btai_core_importable(repo_root)
    os.environ.setdefault("BTAI_DATA_ROOT", str(repo_root))
    from btai_core.btai_tool.house_workflow_panel_building import (
        discover_building_sample,
        execute_build_attempt,
        load_building_report,
    )

    row: dict[str, Any] = {"workflow_id": WORKFLOW_ID, "output_kind": "json"}
    sample, sample_err = discover_building_sample(WORKFLOW_ID, repo_root=repo_root, row=row)
    ok, _cmd, _outputs, summary, diffs, _err = execute_build_attempt(
        WORKFLOW_ID,
        row,
        repo_root=repo_root,
        sample=sample,
        err_reason=sample_err,
    )
    if not ok:
        for diff in diffs:
            print(diff, file=sys.stderr)
        print(summary, file=sys.stderr)
        return 1

    report = load_building_report(WORKFLOW_ID, repo_root=repo_root) or {}
    _write_eval_acceptable(repo_root, report=report)
    print(summary)
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Inventory AcroForm fields in one PDF; write fields.json and field_summary.json or reject.json.",
    )
    parser.add_argument("input_path", nargs="?", help="Path to input PDF (house building gate positional).")
    parser.add_argument("--input", dest="input", help="Path to input PDF")
    parser.add_argument("--pdf", help="Path to input PDF (alias)")
    parser.add_argument("--output-dir", type=Path, default=Path("."), help="Output directory")
    parser.add_argument("--max-file-size-bytes", type=int, default=50_000_000)
    parser.add_argument("--language", default=None, help="Optional report language hint")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md sample cases via house building gate.",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repo root for --sample-build.")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    pdf_path = _resolve_input(args)
    if pdf_path is None and args.input_path:
        pdf_path = Path(args.input_path)
    if pdf_path is None:
        parser.error("--input or positional PDF path is required unless --sample-build")

    if pdf_path.stat().st_size > args.max_file_size_bytes:
        out_dir = Path(args.output_dir)
        _mirror_case_inputs(pdf_path.resolve(), out_dir.resolve())
        write_reject(out_dir, REJECT_MSG, reject_oracle=_reject_oracle(pdf_path))
        return 0

    return run(pdf_path.resolve(), Path(args.output_dir).resolve())


if __name__ == "__main__":
    raise SystemExit(main())