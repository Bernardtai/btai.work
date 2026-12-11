#!/usr/bin/env python3
"""dembrandt workflow.

Reads one local brand-capture JSON file (--input), validates the required
dembrandt identity fields, and writes the outcome:

- Success (exit 0): the capture payload merged with ``ok: true`` is written
  to --output with every object's keys sorted recursively in lexicographic
  order, including the top level, so ``ok`` occupies its lexicographic
  position among the top-level keys. Serialization is UTF-8 JSON with
  ``indent=2``, ``ensure_ascii=False``, and a trailing newline.
- Rejection (exit 1): ``{"error": "<message>", "ok": false}`` is written to
  ``reject.json`` next to --output (or to --output itself when it is already
  named reject.json), the message is printed as a single line on stderr, and
  the process exits with status 1. Exit code 1 is the expected rejection
  path, not a crash: every failure (unreadable input, non-UTF-8 bytes,
  invalid JSON, non-object root, missing/invalid identity fields, write
  errors) is handled without ever leaking a traceback.

Usage:
    python workflow.py --input <input> --output <output>
    python workflow.py --input capture.json --output result.json
    python workflow.py --input capture.json --output result.json --lang zh-TW
"""

import argparse
import json
import re
import sys
from datetime import datetime
from pathlib import Path

#: Identity fields every brand capture must provide, checked in this order.
REQUIRED_FIELDS = ("tool", "url", "version", "capturedAt")

#: Localized message catalog; ``--lang zh-TW`` maps to the ``zh`` entries.
MESSAGES = {
    "en": {
        "read_failed": "Cannot read input file: {detail}",
        "invalid_json": "Invalid JSON in capture file: {detail}",
        "root_not_object": "Invalid capture: top-level JSON value must be an object.",
        "missing_field": "Invalid capture: missing required field '{field}'.",
        "invalid_field": "Invalid capture: field '{field}' must be a string.",
        "wrong_tool": "Invalid capture: field 'tool' must be 'dembrandt'.",
        "invalid_captured_at": "Invalid capture: field 'capturedAt' must be an ISO-8601 timestamp.",
        "write_failed": "Could not write output: {detail}",
        "unexpected": "Unexpected error: {detail}",
    },
    "zh": {
        "read_failed": "無法讀取輸入檔案：{detail}",
        "invalid_json": "擷取檔案中的 JSON 無效：{detail}",
        "root_not_object": "無效的擷取：頂層 JSON 值必須是物件。",
        "missing_field": "無效的擷取：缺少必要欄位 '{field}'。",
        "invalid_field": "無效的擷取：欄位 '{field}' 必須是字串。",
        "wrong_tool": "無效的擷取：欄位 'tool' 必須是 'dembrandt'。",
        "invalid_captured_at": "無效的擷取：欄位 'capturedAt' 必須是 ISO-8601 時間戳記。",
        "write_failed": "無法寫入輸出：{detail}",
        "unexpected": "未預期的錯誤：{detail}",
    },
}


class WorkflowError(Exception):
    """Recoverable workflow failure, rendered through the message catalog."""

    def __init__(self, key, **params):
        super().__init__(key)
        self.key = key
        self.params = params


def choose_lang(capture, cli_lang):
    """Pick a message-catalog language: CLI flag wins, then capture hints."""
    if cli_lang:
        return cli_lang.split("-")[0].lower()
    if isinstance(capture, dict):
        for key in ("language", "locale"):
            value = capture.get(key)
            if isinstance(value, str) and value.strip():
                return value.split("-")[0].lower()
        text = json.dumps(capture, ensure_ascii=False)
        if re.search(r"[一-龥]", text):
            return "zh"
    return "en"


def msg(lang, key, **params):
    catalog = MESSAGES.get(lang) or MESSAGES["en"]
    template = catalog.get(key) or MESSAGES["en"].get(key, key)
    return template.format(**params)


def is_iso8601(value):
    if not isinstance(value, str):
        return False
    try:
        datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return False
    return True


def validate_capture(capture):
    """Raise WorkflowError when an identity field is missing or malformed."""
    for field in REQUIRED_FIELDS:
        if field not in capture:
            raise WorkflowError("missing_field", field=field)
    if capture.get("tool") != "dembrandt":
        raise WorkflowError("wrong_tool")
    for field in ("url", "version"):
        if not isinstance(capture.get(field), str) or not capture.get(field):
            raise WorkflowError("invalid_field", field=field)
    if not is_iso8601(capture.get("capturedAt")):
        raise WorkflowError("invalid_captured_at")


def sort_keys_recursive(value):
    """Return a copy of ``value`` with every object's keys sorted
    lexicographically at every nesting level. Array order is preserved and
    scalar values are returned unchanged (hex colors and list contents are
    never rewritten)."""
    if isinstance(value, dict):
        return {key: sort_keys_recursive(value[key]) for key in sorted(value.keys())}
    if isinstance(value, list):
        return [sort_keys_recursive(item) for item in value]
    return value


def canonicalize_capture(capture):
    """Merge ``ok: true`` into the capture and sort every object's keys,
    including the top level, so the ``ok`` marker takes its lexicographic
    position among the top-level keys (per the output contract: every
    object's keys, including the top-level ``ok`` key, are sorted
    recursively)."""
    merged = dict(capture)
    merged["ok"] = True
    return sort_keys_recursive(merged)


def serialize(payload):
    """Canonical serialization: two-space indent, raw UTF-8 text
    (ensure_ascii=False), trailing newline. ``payload`` already carries its
    final key order, so ``sort_keys`` stays off."""
    return json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=False) + "\n"


def write_json(path, payload):
    parent = path.parent
    if str(parent) not in ("", "."):
        parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as handle:
        handle.write(serialize(payload))


def reject_target(output_path):
    if output_path.name == "reject.json":
        return output_path
    return output_path.with_name("reject.json")


def load_capture(path):
    """Read and parse the capture JSON; raise WorkflowError on any problem.

    Reads bytes first, then decodes explicitly, so that both OSError
    (missing/unreadable file) and UnicodeDecodeError (non UTF-8 bytes) are
    converted into clean rejections instead of tracebacks.
    """
    try:
        raw_bytes = path.read_bytes()
    except OSError as exc:
        raise WorkflowError("read_failed", detail=str(exc)) from None
    try:
        raw = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise WorkflowError("invalid_json", detail=str(exc)) from None
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise WorkflowError("invalid_json", detail=str(exc)) from None
    if not isinstance(data, dict):
        raise WorkflowError("root_not_object")
    return data


def write_rejection(output_path, text):
    """Emit reject.json beside --output plus a single stderr line; exit 1.

    Never raises: if even the reject write fails, the reason is reported on
    stderr instead, so the process always ends with a clean exit code and
    no traceback.
    """
    try:
        write_json(reject_target(output_path), {"error": text, "ok": False})
    except Exception as exc:
        print(msg("en", "write_failed", detail=str(exc)), file=sys.stderr)
    print(text, file=sys.stderr)
    return 1


def build_parser():
    parser = argparse.ArgumentParser(
        prog="dembrandt",
        description="Normalize a dembrandt extraction capture into canonical JSON.",
    )
    parser.add_argument(
        "--input",
        required=True,
        help="Path to a dembrandt extraction JSON capture.",
    )
    parser.add_argument(
        "--output",
        default="result.json",
        help=(
            "Path to write result.json on success; reject.json is written "
            "beside it on rejection."
        ),
    )
    parser.add_argument(
        "--lang",
        default=None,
        help="Optional language tag for user-facing messages: en (default) or zh-TW.",
    )
    return parser


def main(argv=None):
    """CLI entry point; returns the process exit code.

    Success path (exit 0): ``ok: true`` is merged into the validated capture
    and the whole payload is key-sorted recursively, top level included, so
    ``ok`` sits in its lexicographic position; the result is written to
    --output. Rejection path (exit 1): a localized message goes to
    reject.json beside --output and to stderr; --output itself is never
    written on rejection.
    """
    args = build_parser().parse_args(argv)
    input_path = Path(args.input)
    output_path = Path(args.output)
    lang = choose_lang(None, args.lang)

    try:
        data = load_capture(input_path)
    except WorkflowError as exc:
        return write_rejection(output_path, msg(lang, exc.key, **exc.params))

    lang = choose_lang(data, args.lang)

    try:
        validate_capture(data)
    except WorkflowError as exc:
        return write_rejection(output_path, msg(lang, exc.key, **exc.params))

    try:
        write_json(output_path, canonicalize_capture(data))
        return 0
    except Exception as exc:
        return write_rejection(output_path, msg(lang, "write_failed", detail=str(exc)))


if __name__ == "__main__":
    sys.exit(main())
