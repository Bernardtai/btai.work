#!/usr/bin/env python3
import argparse
import json
import sys
from pathlib import Path
from typing import Dict, List, Tuple

BACKSLASH = chr(92)
EMPTY_ERROR = "Input file is empty or not usable"
MODES = frozenset({"keys", "decoded", "duplicates"})

_CASE_DIR_MODE = {
    "line_continuation": "keys",
    "unicode_escape": "decoded",
}


def _has_continuation(s: str) -> bool:
    n = 0
    for ch in reversed(s):
        if ch == BACKSLASH:
            n += 1
        else:
            break
    return n % 2 == 1


def logical_lines(text: str) -> List[str]:
    lines = text.splitlines()
    logical: List[str] = []
    buf = ""
    for line in lines:
        if buf:
            buf += line.lstrip()
        else:
            buf = line
        if _has_continuation(buf):
            buf = buf[:-1]
            continue
        logical.append(buf)
        buf = ""
    if buf:
        logical.append(buf)
    return logical


def _split_key_value(line: str) -> Tuple[str, str]:
    i = 0
    n = len(line)
    while i < n:
        ch = line[i]
        if ch in "=:" or ch.isspace():
            break
        if ch == BACKSLASH:
            i += 2
            continue
        i += 1
    key_raw = line[:i]
    while i < n and line[i].isspace():
        i += 1
    if i < n and line[i] in "=:":
        i += 1
        while i < n and line[i].isspace():
            i += 1
    value_raw = line[i:]
    return key_raw, value_raw


def decode_properties(s: str) -> str:
    out: List[str] = []
    i = 0
    n = len(s)
    while i < n:
        ch = s[i]
        if ch != BACKSLASH:
            out.append(ch)
            i += 1
            continue
        i += 1
        if i >= n:
            out.append(BACKSLASH)
            break
        esc = s[i]
        i += 1
        if esc == "t":
            out.append(chr(9))
        elif esc == "n":
            out.append(chr(10))
        elif esc == "r":
            out.append(chr(13))
        elif esc == "f":
            out.append(chr(12))
        elif esc == "u":
            hex4 = s[i : i + 4]
            if len(hex4) == 4 and all(c in "0123456789abcdefABCDEF" for c in hex4):
                out.append(chr(int(hex4, 16)))
                i += 4
            else:
                out.append("u")
        else:
            out.append(esc)
    return "".join(out)


def parse_properties(text: str) -> List[Dict[str, str]]:
    entries: List[Dict[str, str]] = []
    for logical in logical_lines(text):
        s = logical.lstrip()
        if not s or s[0] in "#!":
            continue
        key_raw, value_raw = _split_key_value(s)
        entries.append(
            {
                "key": decode_properties(key_raw),
                "value": decode_properties(value_raw),
            }
        )
    return entries


def build_result(mode: str, source: str, encoding: str, entries: List[Dict[str, str]]) -> Dict[str, object]:
    base: Dict[str, object] = {
        "mode": mode,
        "source": source,
        "encoding": encoding,
    }
    if mode == "keys":
        seen = set()
        keys: List[str] = []
        for e in entries:
            k = e["key"]
            if k not in seen:
                seen.add(k)
                keys.append(k)
        base["count"] = len(keys)
        base["keys"] = keys
    elif mode == "decoded":
        base["count"] = len(entries)
        base["entries"] = entries
    elif mode == "duplicates":
        counts: Dict[str, List[str]] = {}
        order: List[str] = []
        for e in entries:
            k = e["key"]
            if k not in counts:
                counts[k] = []
                order.append(k)
            counts[k].append(e["value"])
        duplicates = []
        for k in order:
            vals = counts[k]
            if len(vals) > 1:
                duplicates.append({"key": k, "count": len(vals), "values": vals})
        base["count"] = len(duplicates)
        base["duplicates"] = duplicates
    else:
        raise ValueError("unsupported mode: " + mode)
    return base


def resolve_output_dir(args: argparse.Namespace, input_path: Path) -> Path:
    if args.output_dir:
        return Path(args.output_dir)
    if args.output:
        return Path(args.output).parent
    return input_path.parent


def resolve_output_path(args: argparse.Namespace, input_path: Path, filename: str) -> Path:
    if args.output and filename == "result.json" and Path(args.output).suffix.lower() == ".json":
        return Path(args.output)
    if args.output_dir:
        return Path(args.output_dir) / filename
    if args.output:
        return Path(args.output).parent / filename
    return input_path.with_name(filename)


def write_reject(output_path: Path, message: str) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2, sort_keys=True)
            + "\n",
            encoding="utf-8",
        )


def is_empty_or_unusable(path: Path) -> bool:
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    if not raw.strip():
        return True
    text = path.read_text(encoding="utf-8-sig", errors="replace")
    return not text.strip()


def effective_mode(requested: str | None, input_path: Path) -> str:
    if requested:
        if requested not in MODES:
            raise ValueError(f"mode must be one of {sorted(MODES)}")
        return requested
    mapped = _CASE_DIR_MODE.get(input_path.parent.name)
    if mapped:
        return mapped
    return "keys"


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Read a single .properties file and emit result.json by mode.")
    parser.add_argument("--input", required=True, help="Path to a single .properties file")
    parser.add_argument("--output", help="Path to result.json")
    parser.add_argument("--output-dir", help="Directory to write result.json")
    parser.add_argument(
        "--mode",
        default=None,
        choices=sorted(MODES),
        help="keys, decoded, or duplicates (inferred from sample case dir when omitted).",
    )
    parser.add_argument("--encoding", default="utf-8", help="Input text encoding (default: utf-8)")
    parser.add_argument("--lang", help="User language hint for messages")
    return parser


def main(argv=None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    input_path = Path(args.input)

    if not input_path.is_file():
        print("input not found: " + str(input_path), file=sys.stderr)
        return 2

    out_dir = resolve_output_dir(args, input_path)

    if is_empty_or_unusable(input_path):
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(reject_path, EMPTY_ERROR)
        print(f"rejected: {EMPTY_ERROR}", file=sys.stderr)
        return 0

    try:
        mode = effective_mode(args.mode, input_path)
    except ValueError as exc:
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(reject_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    try:
        text = input_path.read_text(encoding=args.encoding)
        entries = parse_properties(text)
        result = build_result(mode, str(input_path.resolve()), args.encoding, entries)
    except (OSError, UnicodeError, ValueError) as exc:
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(reject_path, EMPTY_ERROR)
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    output_path = resolve_output_path(args, input_path, "result.json")
    out_dir.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())