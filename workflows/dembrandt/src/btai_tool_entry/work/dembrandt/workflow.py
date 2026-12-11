#!/usr/bin/env python3
"""dembrandt workflow.

Reads one local brand-capture JSON file (--input), validates dembrandt identity
fields, and writes the outcome to --output:

- Success: recursively key-sorted capture merged with ``ok: true`` at the end
  of the top-level object (exit 0).
- Rejection: ``{"ok": false, "error": "<message>"}`` written to --output when
  it is already reject.json, otherwise to reject.json beside --output (exit 2).

Usage:
    python workflow.py --input <input> --output <output>
    python workflow.py --input capture.json --output result.json
"""

import argparse
import json
import re
from datetime import datetime
from pathlib import Path

MESSAGES = {
    "en": {
        "read_failed": "Could not read input file: {detail}",
        "invalid_json": "Invalid JSON input: {detail}",
        "root_not_object": "Root JSON value must be an object.",
        "missing_field": "Missing required field: {field}",
        "wrong_tool": "Field tool must be dembrandt.",
        "invalid_field": "Field {field} must be a non-empty string.",
        "invalid_captured_at": "Field capturedAt must be an ISO-8601 string.",
        "write_failed": "Could not write output: {detail}",
        "unexpected": "Unexpected error: {detail}",
    },
    "zh": {
        "read_failed": "無法讀取輸入檔案：{detail}",
        "invalid_json": "輸入 JSON 無效：{detail}",
        "root_not_object": "根 JSON 值必須是物件。",
        "missing_field": "缺少必要欄位：{field}",
        "wrong_tool": "欄位 tool 必須是 dembrandt。",
        "invalid_field": "欄位 {field} 必須是非空字串。",
        "invalid_captured_at": "欄位 capturedAt 必須是 ISO-8601 字串。",
        "write_failed": "無法寫入輸出：{detail}",
        "unexpected": "未預期的錯誤：{detail}",
    },
}


class ValidationError(Exception):
    pass


def choose_lang(capture, cli_lang):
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


def msg(lang, key, **kwargs):
    catalog = MESSAGES.get(lang, MESSAGES["en"])
    template = catalog.get(key, MESSAGES["en"].get(key, key))
    return template.format(**kwargs)


def is_iso8601(value):
    if not isinstance(value, str):
        return False
    try:
        datetime.fromisoformat(value.replace("Z", "+00:00"))
        return True
    except ValueError:
        return False


def sort_keys_recursive(value):
    if isinstance(value, dict):
        return {key: sort_keys_recursive(value[key]) for key in sorted(value.keys())}
    if isinstance(value, list):
        return [sort_keys_recursive(item) for item in value]
    return value


def normalize_capture(data):
    return sort_keys_recursive(data)


def dembrandt_capture_error(data):
    if not isinstance(data, dict):
        return None
    if "tool" not in data or data.get("tool") != "dembrandt":
        return "invalid dembrandt extraction capture: required field 'tool' must be 'dembrandt'"
    return None


def validate_capture(data, lang):
    if not isinstance(data, dict):
        raise ValidationError(msg(lang, "root_not_object"))
    capture_err = dembrandt_capture_error(data)
    if capture_err:
        raise ValidationError(capture_err)
    required = ["url", "version", "capturedAt"]
    for field in required:
        if field not in data:
            raise ValidationError(msg(lang, "missing_field", field=field))
    for field in ["url", "version"]:
        if not isinstance(data.get(field), str) or not data.get(field):
            raise ValidationError(msg(lang, "invalid_field", field=field))
    if not is_iso8601(data.get("capturedAt")):
        raise ValidationError(msg(lang, "invalid_captured_at"))
    return data


def write_json(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def reject_target(output_path):
    if output_path.name == "reject.json":
        return output_path
    return output_path.with_name("reject.json")


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Normalize a dembrandt extraction capture into canonical JSON."
    )
    parser.add_argument("--input", required=True, help="Path to a dembrandt extraction JSON capture.")
    parser.add_argument("--output", default="result.json", help="Path to write result.json or reject.json.")
    parser.add_argument("--lang", default=None, help="Optional language tag for user-facing messages.")
    args = parser.parse_args(argv)

    input_path = Path(args.input)
    output_path = Path(args.output)
    lang = args.lang or "en"

    try:
        raw = input_path.read_text(encoding="utf-8")
    except OSError as exc:
        write_json(reject_target(output_path), {"ok": False, "error": msg(lang, "read_failed", detail=str(exc))})
        return 2

    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        write_json(reject_target(output_path), {"ok": False, "error": msg(lang, "invalid_json", detail=str(exc))})
        return 2

    if not isinstance(data, dict):
        write_json(reject_target(output_path), {"ok": False, "error": msg(lang, "root_not_object")})
        return 2

    lang = choose_lang(data, args.lang)

    try:
        validate_capture(data, lang)
        normalized = normalize_capture(data)
        write_json(output_path, normalized)
        return 0
    except ValidationError as exc:
        write_json(reject_target(output_path), {"ok": False, "error": str(exc)})
        return 2
    except Exception as exc:
        write_json(reject_target(output_path), {"ok": False, "error": msg(lang, "unexpected", detail=str(exc))})
        return 2


if __name__ == "__main__":
    raise SystemExit(main())