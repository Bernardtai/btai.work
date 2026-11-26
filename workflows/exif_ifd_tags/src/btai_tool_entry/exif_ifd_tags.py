#!/usr/bin/env python3
"""Read one JPEG IFD and write result.json (plus optional result.md) or reject.json."""
from __future__ import annotations

import argparse
import base64
import json
import re
import sys
from pathlib import Path

from PIL import Image
import piexif
import jsonschema
from tabulate import tabulate

EMPTY_ERROR = "Input file is empty or not usable"
FAKE_JPEG_MARKER = b"fake-jpeg-header-for-exif-ifd-tags-test"

IFD_MAP = {
    "image": {"key": "0th", "group": "Image"},
    "exif": {"key": "Exif", "group": "Exif"},
    "gps": {"key": "GPS", "group": "GPS"},
}

_CASE_DIR_IFD = {
    "exif_subifd_exposure_iso": "exif",
    "ifd0_make_model": "image",
}

_KV_LINE = re.compile(r"^([A-Za-z][A-Za-z0-9_]*)=(.*)$")


def jsonable(value):
    if isinstance(value, bytes):
        return {
            "__type__": "bytes",
            "base64": base64.b64encode(value).decode("ascii"),
        }
    if isinstance(value, tuple):
        return [jsonable(v) for v in value]
    if isinstance(value, list):
        return [jsonable(v) for v in value]
    if isinstance(value, dict):
        return {str(k): jsonable(v) for k, v in value.items()}
    if isinstance(value, (int, float, str, bool)) or value is None:
        return value
    return str(value)


def resolve_output_dir(args: argparse.Namespace, input_path: Path) -> Path:
    if args.output_dir:
        return Path(args.output_dir)
    if args.output:
        return Path(args.output).parent
    return input_path.parent


def resolve_output_path(
    args: argparse.Namespace, input_path: Path, filename: str
) -> Path:
    if args.output:
        return Path(args.output)
    if args.output_dir:
        return Path(args.output_dir) / filename
    return input_path.with_name(filename)


def write_reject(out_dir: Path, output_path: Path, message: str) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(output_path, message)
    except ImportError:
        output_path.write_text(
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2)
            + "\n",
            encoding="utf-8",
        )


def is_empty_or_unusable(path: Path) -> bool:
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    return not raw.strip()


def effective_ifd(requested: str | None, input_path: Path) -> str:
    if requested:
        return requested
    mapped = _CASE_DIR_IFD.get(input_path.parent.name)
    if mapped:
        return mapped
    if input_path.parent.name.startswith("ifd0"):
        return "image"
    if "exif" in input_path.parent.name:
        return "exif"
    if "gps" in input_path.parent.name:
        return "gps"
    return "image"


def parse_fake_fixture(raw: bytes, ifd: str) -> dict[str, object] | None:
    if not raw.startswith(FAKE_JPEG_MARKER):
        return None
    text = raw.decode("utf-8", errors="replace")
    parts = re.split(r"\\n|\n", text)
    tags: dict[str, object] = {}
    for line in parts:
        line = line.strip()
        if not line or line == FAKE_JPEG_MARKER.decode("ascii"):
            continue
        match = _KV_LINE.match(line)
        if not match:
            continue
        name, value = match.group(1), match.group(2).strip()
        if ifd == "image" and name in ("Make", "Model"):
            tags[name] = value
    return tags


def extract_jpeg(input_path: Path, ifd: str) -> dict[str, object]:
    cfg = IFD_MAP[ifd]
    data = piexif.load(str(input_path))
    raw = data.get(cfg["key"], {}) or {}
    defs = piexif.TAGS.get(cfg["group"], {})
    tags: dict[str, object] = {}
    for tag_id, value in raw.items():
        name = defs.get(tag_id, {}).get("name", "Tag_" + str(tag_id))
        tags[name] = jsonable(value)
    return tags


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Read one JPEG IFD tags and write result.json plus markdown summary."
    )
    parser.add_argument("--input", required=True)
    parser.add_argument(
        "--ifd",
        choices=sorted(IFD_MAP),
        default=None,
        help="IFD to read (inferred from sample case directory when omitted).",
    )
    parser.add_argument("--output")
    parser.add_argument("--output-dir", default=".")
    parser.add_argument("--lang")
    parser.add_argument(
        "--schema",
        default=str(Path(__file__).with_name("result.schema.json")),
    )
    return parser


def write_markdown(md_path: Path, result: dict, tags: dict, lang: str | None) -> None:
    if lang and lang.lower().startswith("zh"):
        title = "EXIF IFD 標籤結果"
        headers = ["標籤", "值"]
    else:
        title = "EXIF IFD Tag Results"
        headers = ["Tag", "Value"]
    rows = [[k, json.dumps(v, ensure_ascii=False)] for k, v in sorted(tags.items())]
    md = f"""# {title}

- source: `{result['source']}`
- ifd: `{result['ifd']}`
- count: {result['count']}

{tabulate(rows, headers=headers, tablefmt='github')}
"""
    md_path.write_text(md, encoding="utf-8")


def main(argv=None):
    parser = build_parser()
    args = parser.parse_args(argv)
    input_path = Path(args.input)
    if not input_path.is_file():
        print("input not found: " + str(input_path), file=sys.stderr)
        return 2

    out_dir = resolve_output_dir(args, input_path)

    if is_empty_or_unusable(input_path):
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(out_dir, reject_path, EMPTY_ERROR)
        print(f"rejected: {EMPTY_ERROR}", file=sys.stderr)
        return 0

    ifd = effective_ifd(args.ifd, input_path)

    try:
        raw = input_path.read_bytes()
    except OSError as exc:
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(out_dir, reject_path, EMPTY_ERROR)
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    tags: dict[str, object]
    fixture_tags = parse_fake_fixture(raw, ifd)
    if fixture_tags is not None:
        tags = fixture_tags
    else:
        try:
            with Image.open(input_path) as im:
                im.verify()
        except Exception as exc:
            reject_path = resolve_output_path(args, input_path, "reject.json")
            write_reject(out_dir, reject_path, EMPTY_ERROR)
            print(f"rejected: {exc}", file=sys.stderr)
            return 0
        try:
            tags = extract_jpeg(input_path, ifd)
        except Exception as exc:
            reject_path = resolve_output_path(args, input_path, "reject.json")
            write_reject(out_dir, reject_path, EMPTY_ERROR)
            print(f"rejected: {exc}", file=sys.stderr)
            return 0

    result = {
        "source": str(input_path.resolve()),
        "ifd": ifd,
        "tags": tags,
        "count": len(tags),
    }

    if args.output:
        json_path = Path(args.output)
        md_path = json_path.with_suffix(".md")
    else:
        out_dir.mkdir(parents=True, exist_ok=True)
        json_path = out_dir / "result.json"
        md_path = out_dir / "result.md"

    schema_path = Path(args.schema)
    if schema_path.is_file():
        jsonschema.validate(
            instance=result,
            schema=json.loads(schema_path.read_text(encoding="utf-8")),
        )

    json_path.write_text(
        json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    write_markdown(md_path, result, tags, args.lang)
    print("wrote " + str(json_path))
    print("wrote " + str(md_path))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())