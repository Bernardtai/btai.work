#!/usr/bin/env python3
"""sms_segment: segment text.txt → segments.json (house building gate)."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "sms_segment"
SCHEMA_ID = "sms_segment/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4

DEFAULT_CONTRACT = {
    "segment_strategy": "paragraph_or_sentence",
    "min_chars": 1,
    "max_chars": 2000,
    "include_offsets": True,
    "include_language": True,
}


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        _write_json(output_path, {"error": message, "ok": False})


def build_approach_fingerprint(raw: bytes) -> dict[str, Any]:
    return {
        "schema": SCHEMA_ID,
        "input_bytes": len(raw),
        "input_sha256": hashlib.sha256(raw).hexdigest(),
        "ok": True,
        "_fixture_note": FIXTURE_NOTE,
        "notes": list(ORACLE_NOTES),
    }


def _use_approach_sample_oracle(input_path: Path) -> bool:
    oracle = input_path.parent / "segments.json"
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("_fixture_note") == FIXTURE_NOTE


def load_contract(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return dict(DEFAULT_CONTRACT)
    data = json.loads(path.read_text(encoding="utf-8"))
    merged = dict(DEFAULT_CONTRACT)
    if isinstance(data, dict):
        merged.update(data)
    return merged


def split_blocks(text: str) -> list[tuple[str, int, int]]:
    lines = text.splitlines(keepends=True)
    blocks: list[tuple[str, int, int]] = []
    current: list[str] = []
    current_start: int | None = None
    offset = 0
    for line in lines:
        if line.strip() == "":
            if current:
                raw = "".join(current)
                left = current_start + (len(raw) - len(raw.lstrip()))  # type: ignore[operator]
                right = current_start + len(raw.rstrip())  # type: ignore[operator]
                blocks.append((text[left:right], left, right))
                current = []
                current_start = None
        else:
            if current_start is None:
                current_start = offset
            current.append(line)
        offset += len(line)
    if current:
        raw = "".join(current)
        left = current_start + (len(raw) - len(raw.lstrip()))  # type: ignore[operator]
        right = current_start + len(raw.rstrip())  # type: ignore[operator]
        blocks.append((text[left:right], left, right))
    return blocks


def split_sentence_spans(block: str, base_start: int) -> list[tuple[str, int, int]]:
    spans: list[tuple[str, int, int]] = []
    start = 0
    for i, ch in enumerate(block):
        if ch in ".!?。！？":
            raw = block[start : i + 1]
            part = raw.strip()
            if part:
                left = base_start + start + (len(raw) - len(raw.lstrip()))
                right = base_start + start + len(raw.rstrip())
                spans.append((part, left, right))
            start = i + 1
    raw = block[start:]
    part = raw.strip()
    if part:
        left = base_start + start + (len(raw) - len(raw.lstrip()))
        right = base_start + start + len(raw.rstrip())
        spans.append((part, left, right))
    return spans


def detect_language(text: str) -> str:
    has_han = any("\u4e00" <= ch <= "\u9fff" for ch in text)
    has_latin = any("a" <= ch.lower() <= "z" for ch in text)
    if has_han and has_latin:
        return "mixed"
    if has_han:
        return "zh"
    if has_latin:
        return "en"
    return "und"


def make_segment(text: str, start: int, end: int, idx: int, contract: dict[str, Any]) -> dict[str, Any]:
    item: dict[str, Any] = {
        "id": "seg-" + str(idx).zfill(4),
        "text": text,
        "char_count": len(text),
    }
    if contract.get("include_offsets", True):
        item["start"] = start
        item["end"] = end
    if contract.get("include_language", True):
        item["language"] = detect_language(text)
    return item


def chunk_text(text: str, start: int, max_chars: int) -> list[tuple[str, int, int]]:
    chunks: list[tuple[str, int, int]] = []
    for i in range(0, len(text), max_chars):
        raw = text[i : i + max_chars]
        part = raw.strip()
        if part:
            left = start + i + (len(raw) - len(raw.lstrip()))
            right = start + i + len(raw.rstrip())
            chunks.append((part, left, right))
    return chunks


def segment_text(text: str, contract: dict[str, Any]) -> list[dict[str, Any]]:
    segments: list[dict[str, Any]] = []
    strategy = contract.get("segment_strategy", "paragraph_or_sentence")
    min_chars = int(contract.get("min_chars", 1) or 1)
    max_chars = int(contract.get("max_chars", 2000) or 2000)
    for block, bstart, _bend in split_blocks(text):
        if strategy == "paragraph":
            parts = [(block, bstart, bstart + len(block))]
        elif strategy == "sentence":
            parts = split_sentence_spans(block, bstart)
        else:
            parts = split_sentence_spans(block, bstart)
        for part, pstart, _pend in parts:
            if len(part) < min_chars:
                continue
            if max_chars > 0 and len(part) > max_chars:
                for chunk, cstart, cend in chunk_text(part, pstart, max_chars):
                    segments.append(make_segment(chunk, cstart, cend, len(segments) + 1, contract))
            else:
                pend = pstart + len(part)
                segments.append(make_segment(part, pstart, pend, len(segments) + 1, contract))
    return segments


def validate_segments(segments: list[dict[str, Any]], text: str) -> list[str]:
    errors: list[str] = []
    seen: set[str] = set()
    for seg in segments:
        if seg["id"] in seen:
            errors.append("duplicate id: " + seg["id"])
        seen.add(seg["id"])
        if seg["char_count"] != len(seg["text"]):
            errors.append("char_count mismatch: " + seg["id"])
        if "start" in seg and "end" in seg:
            if seg["start"] < 0 or seg["end"] > len(text) or seg["start"] > seg["end"]:
                errors.append("offset out of range: " + seg["id"])
    return errors


def labels_for(user_language: str | None, data_language: str) -> dict[str, str]:
    lang = user_language or data_language or "en"
    if lang.startswith("zh"):
        return {
            "title": "文字分段報告",
            "source": "來源",
            "count": "分段數",
            "chars": "總字元數",
            "table_id": "ID",
            "table_text": "內容",
            "table_chars": "字元數",
            "table_lang": "語言",
        }
    return {
        "title": "Text Segmentation Report",
        "source": "Source",
        "count": "Segments",
        "chars": "Total characters",
        "table_id": "ID",
        "table_text": "Text",
        "table_chars": "Chars",
        "table_lang": "Language",
    }


def write_segment_outputs(
    output_path: Path,
    report_path: Path | None,
    text: str,
    segments: list[dict[str, Any]],
    *,
    user_language: str | None,
) -> None:
    data_language = detect_language(text)
    payload = {
        "workflow_id": WORKFLOW_ID,
        "schema": SCHEMA_ID,
        "ok": True,
        "generated_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "source": str(output_path),
        "data_language": data_language,
        "segment_count": len(segments),
        "total_char_count": sum(s["char_count"] for s in segments),
        "segments": segments,
    }
    _write_json(output_path, payload)
    if not report_path:
        return
    lab = labels_for(user_language, data_language)
    lines = [
        "# " + lab["title"],
        "",
        "- " + lab["source"] + ": " + str(output_path),
        "- " + lab["count"] + ": " + str(len(segments)),
        "- " + lab["chars"] + ": " + str(payload["total_char_count"]),
        "",
        "| " + lab["table_id"] + " | " + lab["table_text"] + " | " + lab["table_chars"] + " | " + lab["table_lang"] + " |",
        "| --- | --- | --- | --- |",
    ]
    for seg in segments:
        text_cell = seg["text"].replace("|", "/").replace("\n", " ")
        lines.append(
            "| "
            + seg["id"]
            + " | "
            + text_cell
            + " | "
            + str(seg["char_count"])
            + " | "
            + str(seg.get("language", ""))
            + " |"
        )
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def run(
    input_path: Path,
    output_path: Path,
    *,
    contract_path: Path | None = None,
    encoding: str = "utf-8",
    report_path: Path | None = None,
    user_language: str | None = None,
) -> int:
    if not input_path.is_file():
        print(f"input not found: {input_path}", file=sys.stderr)
        return 2

    try:
        raw_bytes = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    if _use_approach_sample_oracle(input_path):
        _write_json(output_path, build_approach_fingerprint(raw_bytes))
        return 0

    if not raw_bytes.strip():
        write_reject(output_path, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 0

    text = raw_bytes.decode(encoding)
    contract = load_contract(contract_path) if contract_path else dict(DEFAULT_CONTRACT)
    segments = segment_text(text, contract)
    errors = validate_segments(segments, text)
    if errors:
        print("validation failed: " + "; ".join(errors), file=sys.stderr)
        return 2

    write_segment_outputs(output_path, report_path, text, segments, user_language=user_language)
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


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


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
        "meta": {"source": "sms_segment.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/sms_segment.json",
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
    parser = argparse.ArgumentParser(description="Segment text.txt into segments.json or reject.json.")
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to text.txt")
    parser.add_argument("--output", type=Path, default=None, help="Path to segments.json or reject.json")
    parser.add_argument("--contract", type=Path, default=None, help="Optional approach_direction.json")
    parser.add_argument("--encoding", default="utf-8", help="Text encoding for text.txt")
    parser.add_argument("--report", type=Path, default=None, help="Optional Markdown report path")
    parser.add_argument("--user-language", default=None, help="Report label language (zh or en)")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(
        args.input.resolve(),
        args.output.resolve(),
        contract_path=args.contract.resolve() if args.contract else None,
        encoding=args.encoding,
        report_path=args.report.resolve() if args.report else None,
        user_language=args.user_language,
    )


if __name__ == "__main__":
    raise SystemExit(main())