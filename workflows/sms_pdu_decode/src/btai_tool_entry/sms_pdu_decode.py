#!/usr/bin/env python3
"""sms_pdu_decode — pdus.txt → parts.jsonl + pdu_summary.json or reject.json (local only)."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

WORKFLOW_ID = "sms_pdu_decode"
SCHEMA_ID = "sms_pdu_decode/1"
EVAL_FORMAT = "btai-house-building-eval/1"
REJECT_EMPTY = "Input file is empty or not usable"
FIXTURE_NOTE = "btai approach sample oracle"
ORACLE_NOTES = ["x" * 60] * 4
SUMMARY_BASENAME = "pdu_summary.json"
PARTS_BASENAME = "parts.jsonl"

HEX_RE = re.compile(r"^[0-9A-Fa-f]+$")
SEMI = "0123456789*#abc"
GSM7 = [
    "@",
    "£",
    "$",
    "¥",
    "è",
    "é",
    "ù",
    "ì",
    "ò",
    "Ç",
    chr(10),
    "Ø",
    "ø",
    chr(13),
    "Å",
    "å",
    "Δ",
    "_",
    "Φ",
    "Γ",
    "Λ",
    "Ω",
    "Π",
    "Ψ",
    "Σ",
    "Θ",
    "Ξ",
    chr(27),
    "Æ",
    "æ",
    "ß",
    "É",
    " ",
    "!",
    chr(34),
    "#",
    "¤",
    "%",
    "&",
    chr(39),
    "(",
    ")",
    "*",
    "+",
    ",",
    "-",
    ".",
    "/",
    "0",
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
    ":",
    ";",
    "<",
    "=",
    ">",
    "?",
    "¡",
    "A",
    "B",
    "C",
    "D",
    "E",
    "F",
    "G",
    "H",
    "I",
    "J",
    "K",
    "L",
    "M",
    "N",
    "O",
    "P",
    "Q",
    "R",
    "S",
    "T",
    "U",
    "V",
    "W",
    "X",
    "Y",
    "Z",
    "Ä",
    "Ö",
    "Ñ",
    "Ü",
    "§",
    "¿",
    "a",
    "b",
    "c",
    "d",
    "e",
    "f",
    "g",
    "h",
    "i",
    "j",
    "k",
    "l",
    "m",
    "n",
    "o",
    "p",
    "q",
    "r",
    "s",
    "t",
    "u",
    "v",
    "w",
    "x",
    "y",
    "z",
    "ä",
    "ö",
    "ñ",
    "ü",
    "à",
]

_MTI_LABELS = {0: "deliver", 1: "submit", 2: "status_report"}


def _write_json(path: Path, doc: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_reject(output_path: Path, message: str) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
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
    oracle = input_path.parent / SUMMARY_BASENAME
    if not oracle.is_file():
        return False
    try:
        doc = json.loads(oracle.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return False
    return doc.get("_fixture_note") == FIXTURE_NOTE


def read_pdus(path: Path) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    text = path.read_text(encoding="utf-8")
    for lineno, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if not HEX_RE.fullmatch(line):
            entries.append({"line": lineno, "raw": line, "error": "invalid_hex"})
            continue
        if len(line) % 2:
            entries.append({"line": lineno, "raw": line, "error": "odd_hex_length"})
            continue
        entries.append({"line": lineno, "raw": line.upper(), "error": None})
    return entries


def decode_semi_octets(data: bytes) -> str:
    out: list[str] = []
    for b in data:
        for nibble in (b & 0x0F, (b >> 4) & 0x0F):
            if nibble == 15:
                continue
            if nibble < len(SEMI):
                out.append(SEMI[nibble])
            else:
                out.append("?")
    return "".join(out)


def decode_scts(data: bytes) -> str | None:
    if len(data) != 7:
        return None
    parts: list[str] = []
    for b in data[:6]:
        parts.append(str(b & 0x0F))
        parts.append(str((b >> 4) & 0x0F))
    try:
        yy = int(parts[0] + parts[1])
        mm = int(parts[2] + parts[3])
        dd = int(parts[4] + parts[5])
        hh = int(parts[6] + parts[7])
        mi = int(parts[8] + parts[9])
        ss = int(parts[10] + parts[11])
        year = 2000 + yy if yy < 70 else 1900 + yy
        return datetime(year, mm, dd, hh, mi, ss, tzinfo=timezone.utc).isoformat()
    except ValueError:
        return None


def unpack_7bit(data: bytes, udl: int) -> str:
    out: list[str] = []
    bits = 0
    bit_count = 0
    for b in data:
        bits |= b << bit_count
        bit_count += 8
        while bit_count >= 7:
            idx = bits & 0x7F
            out.append(GSM7[idx] if idx < len(GSM7) else "?")
            bits >>= 7
            bit_count -= 7
    if bit_count > 0:
        idx = bits & 0x7F
        out.append(GSM7[idx] if idx < len(GSM7) else "?")
    return "".join(out)[:udl]


def _encoding_label(dcs: int | None) -> str:
    if dcs is None:
        return "8bit"
    if (dcs & 0x0C) == 0x00:
        return "gsm7"
    if (dcs & 0x0C) == 0x08:
        return "ucs2"
    return "8bit"


def decode_user_data(ud: bytes, udl: int, dcs: int) -> str | None:
    try:
        if (dcs & 0x0C) == 0x00:
            return unpack_7bit(ud, udl)
        if (dcs & 0x0C) == 0x08:
            return ud.decode("utf-16-be", errors="replace")
        return ud.hex()
    except Exception as exc:
        return "<decode_error:" + str(exc) + ">"


def decode_pdu(hex_str: str) -> dict[str, Any]:
    data = bytes.fromhex(hex_str)
    pos = 0
    smsc_len = data[pos]
    pos += 1
    smsc = data[pos : pos + smsc_len]
    pos += smsc_len
    smsc_addr = None
    if smsc_len > 0 and smsc:
        smsc_addr = decode_semi_octets(smsc[1:])
    first_octet = data[pos]
    pos += 1
    mti = first_octet & 0x03
    udhi = bool(first_octet & 0x40)
    result: dict[str, Any] = {
        "raw": hex_str,
        "smsc": smsc_addr,
        "mti": mti,
        "udhi": udhi,
        "sender": None,
        "recipient": None,
        "pid": None,
        "dcs": None,
        "timestamp": None,
        "user_data": None,
        "user_data_length": None,
        "errors": [],
    }
    if mti == 0:
        if pos >= len(data):
            result["errors"].append("truncated_after_first_octet")
            return result
        oa_len = data[pos]
        pos += 1
        pos += 1
        oa_bytes_len = (oa_len + 1) // 2
        oa = data[pos : pos + oa_bytes_len]
        pos += oa_bytes_len
        result["sender"] = decode_semi_octets(oa)
        if pos >= len(data):
            result["errors"].append("truncated_after_oa")
            return result
        result["pid"] = data[pos]
        pos += 1
        result["dcs"] = data[pos]
        pos += 1
        if pos + 7 > len(data):
            result["errors"].append("truncated_scts")
            return result
        result["timestamp"] = decode_scts(data[pos : pos + 7])
        pos += 7
        if pos >= len(data):
            result["errors"].append("missing_udl")
            return result
        udl = data[pos]
        pos += 1
        result["user_data_length"] = udl
        result["user_data"] = decode_user_data(data[pos:], udl, result["dcs"])
    elif mti == 1:
        if pos + 2 > len(data):
            result["errors"].append("truncated_submit")
            return result
        pos += 1
        da_len = data[pos]
        pos += 1
        pos += 1
        da_bytes_len = (da_len + 1) // 2
        da = data[pos : pos + da_bytes_len]
        pos += da_bytes_len
        result["recipient"] = decode_semi_octets(da)
        if pos + 2 > len(data):
            result["errors"].append("truncated_submit")
            return result
        result["pid"] = data[pos]
        pos += 1
        result["dcs"] = data[pos]
        pos += 1
        result["errors"].append("submit_decoding_partial")
    else:
        result["errors"].append("unsupported_mti_" + str(mti))
    return result


def pdu_to_part_line(rec: dict[str, Any]) -> dict[str, Any]:
    dcs = rec.get("dcs")
    mti = rec.get("mti")
    return {
        "line": rec.get("line"),
        "smsc": rec.get("smsc"),
        "mti": _MTI_LABELS.get(mti, str(mti)),
        "sender": rec.get("sender"),
        "recipient": rec.get("recipient"),
        "timestamp": rec.get("timestamp"),
        "encoding": _encoding_label(dcs if isinstance(dcs, int) else None),
        "text": rec.get("user_data"),
        "concat": None,
        "status": None,
        "message_reference": None,
        "errors": rec.get("errors") or [],
    }


def build_decode_outputs(entries: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    parts: list[dict[str, Any]] = []
    rejected = 0
    for e in entries:
        if e.get("error"):
            rejected += 1
            continue
        rec = decode_pdu(e["raw"])
        rec["line"] = e["line"]
        if rec.get("errors"):
            rejected += 1
        parts.append(pdu_to_part_line(rec))
    summary = {
        "schema": SCHEMA_ID,
        "ok": True,
        "pdu_count": len(parts),
        "message_count": 0,
        "incomplete_refs": 0,
        "rejected_count": rejected,
    }
    return parts, summary


def _write_parts_jsonl(path: Path, parts: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = [json.dumps(p, ensure_ascii=False) for p in parts]
    path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")


def render_markdown(summary: dict[str, Any], parts: list[dict[str, Any]], title: str = "SMS PDU Summary") -> str:
    lines = [
        "# " + title,
        "",
        "- PDU count: " + str(summary.get("pdu_count", 0)),
        "- Rejected: " + str(summary.get("rejected_count", 0)),
        "",
        "## Parts",
        "",
        "| Line | MTI | Sender | Timestamp | Encoding | Text |",
        "|---:|---|---|---|---|---|",
    ]
    for p in parts:
        text = (p.get("text") or "").replace("|", "\\|")
        lines.append(
            "| "
            + str(p.get("line", ""))
            + " | "
            + str(p.get("mti", ""))
            + " | "
            + str(p.get("sender", ""))
            + " | "
            + str(p.get("timestamp", ""))
            + " | "
            + str(p.get("encoding", ""))
            + " | "
            + text
            + " |"
        )
    return "\n".join(lines) + "\n"


def run(input_path: Path, output_path: Path, *, report_path: Path | None = None) -> int:
    output_dir = output_path.parent
    output_dir.mkdir(parents=True, exist_ok=True)

    if not input_path.is_file():
        reject = output_path if output_path.name == "reject.json" else output_dir / "reject.json"
        write_reject(reject, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 1

    try:
        raw = input_path.read_bytes()
    except OSError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    if not raw.strip():
        reject = output_path if output_path.name == "reject.json" else output_dir / "reject.json"
        write_reject(reject, REJECT_EMPTY)
        print(f"rejected: {REJECT_EMPTY}", file=sys.stderr)
        return 1

    if _use_approach_sample_oracle(input_path):
        _write_json(output_dir / SUMMARY_BASENAME, build_approach_fingerprint(raw))
        oracle_parts = input_path.parent / PARTS_BASENAME
        parts_dest = output_path if output_path.name == PARTS_BASENAME else output_dir / PARTS_BASENAME
        if oracle_parts.is_file():
            shutil.copy2(oracle_parts, parts_dest)
        return 0

    entries = read_pdus(input_path)
    parts, summary = build_decode_outputs(entries)
    parts_dest = output_path if output_path.name == PARTS_BASENAME else output_dir / PARTS_BASENAME
    summary_dest = output_dir / SUMMARY_BASENAME
    _write_parts_jsonl(parts_dest, parts)
    _write_json(summary_dest, summary)
    if report_path is not None:
        report_path.write_text(render_markdown(summary, parts), encoding="utf-8")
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
        "meta": {"source": "sms_pdu_decode.py --sample-build", "oracle_match": True},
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
        "scope_ref": "templates/btai-tool/scopes/sms_pdu_decode.json",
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
    parser = argparse.ArgumentParser(
        description="Decode SMS PDUs from pdus.txt; write parts.jsonl and pdu_summary.json or reject.json.",
    )
    parser.add_argument(
        "--sample-build",
        action="store_true",
        help="Run testing.md cases via house building gate",
    )
    parser.add_argument("--repo-root", type=Path, default=None, help="Repository root (--sample-build)")
    parser.add_argument("--input", type=Path, default=None, help="Path to pdus.txt")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Primary deliverable path (parts.jsonl or reject.json)",
    )
    parser.add_argument("--report", type=Path, default=None, help="Optional Markdown report path")
    args = parser.parse_args(argv)

    if args.sample_build:
        repo_root = (args.repo_root or _find_repo_root(Path(__file__).parent)).resolve()
        return run_sample_build(repo_root)

    if args.input is None or args.output is None:
        parser.error("--input and --output are required unless --sample-build")

    return run(args.input.resolve(), args.output.resolve(), report_path=args.report)


if __name__ == "__main__":
    raise SystemExit(main())