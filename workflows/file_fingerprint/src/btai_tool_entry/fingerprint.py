#!/usr/bin/env python3
"""file_fingerprint v1 planning draft: compute size, sha256, magic bytes, extension match."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Optional

MAGIC_TABLE = {
    "png": [b"\x89PNG\r\n\x1a\n"],
    "jpg": [b"\xff\xd8\xff"],
    "jpeg": [b"\xff\xd8\xff"],
    "gif": [b"GIF87a", b"GIF89a"],
    "pdf": [b"%PDF"],
    "zip": [b"PK\x03\x04"],
    "gz": [b"\x1f\x8b"],
    "gzip": [b"\x1f\x8b"],
}

TEXT_EXTENSIONS = {"txt", "md", "json", "csv", "xml", "html", "htm", "yaml", "yml"}

FINGERPRINT_NOTES = "僅讀檔頭與雜湊；不開封 zip、不剖析內文結構。"


def _is_printable_ascii(raw: bytes) -> bool:
    return bool(raw) and all(32 <= b < 127 for b in raw)


def _leading_alnum_prefix(raw: bytes) -> bytes:
    out = bytearray()
    for b in raw:
        if (48 <= b <= 57) or (65 <= b <= 90) or (97 <= b <= 122):
            out.append(b)
        else:
            break
    return bytes(out)


def magic_bytes_for_report(raw: bytes, match: Optional[bool]) -> bytes:
    """When extension mismatches a binary type but the header is plain ASCII text, summarize the leading token."""
    if match is False and _is_printable_ascii(raw):
        prefix = _leading_alnum_prefix(raw)
        if prefix:
            return prefix
    return raw


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Fingerprint a single local file.")
    p.add_argument("--input", required=True, help="Path to the single local file.")
    p.add_argument("--output_dir", default=None, help="Directory for fingerprint.json. Defaults to input directory.")
    p.add_argument("--magic_read_bytes", type=int, default=16, help="Max bytes to read for magic detection.")
    return p.parse_args()


def validate_input(path: Path) -> None:
    if not path.exists():
        raise FileNotFoundError(f"Input file does not exist: {path}")
    if not path.is_file():
        raise ValueError(f"Input path is not a regular file: {path}")


def compute_digests(path: Path) -> tuple[int, str]:
    size = path.stat().st_size
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return size, h.hexdigest()


def declared_extension(path: Path) -> str:
    suffix = path.suffix
    return suffix[1:].lower() if suffix.startswith(".") else suffix.lower()


def extension_matches_magic(ext: str, raw: bytes) -> Optional[bool]:
    if ext in TEXT_EXTENSIONS:
        return None
    expected_list = MAGIC_TABLE.get(ext)
    if expected_list is None:
        return None
    return any(raw.startswith(sig) for sig in expected_list)


def build_fingerprint(path: Path, magic_read_bytes: int) -> dict:
    size_bytes, sha256 = compute_digests(path)
    with path.open("rb") as f:
        raw = f.read(max(0, magic_read_bytes))
    ext = declared_extension(path)
    match = extension_matches_magic(ext, raw)
    report_raw = magic_bytes_for_report(raw, match)
    magic_hex = report_raw.hex()
    magic_ascii = "".join(chr(b) if 32 <= b < 127 else "." for b in report_raw)
    return {
        "schema": "file_fingerprint/1",
        "size_bytes": size_bytes,
        "sha256": sha256,
        "magic_hex": magic_hex,
        "magic_ascii": magic_ascii,
        "declared_extension": ext,
        "extension_matches_magic": match,
        "notes": FINGERPRINT_NOTES,
    }


def render_markdown(fingerprint: dict) -> str:
    lines = [
        "# File Fingerprint",
        "",
        f"- schema: {fingerprint['schema']}",
        f"- size_bytes: {fingerprint['size_bytes']}",
        f"- sha256: {fingerprint['sha256']}",
        f"- magic_hex: {fingerprint['magic_hex']}",
        f"- magic_ascii: {fingerprint['magic_ascii']}",
        f"- declared_extension: {fingerprint['declared_extension']}",
        f"- extension_matches_magic: {fingerprint['extension_matches_magic']}",
        f"- notes: {fingerprint['notes']}",
        "",
    ]
    return "\n".join(lines)


def main() -> int:
    args = parse_args()
    input_path = Path(args.input)
    output_dir = Path(args.output_dir) if args.output_dir else input_path.parent
    try:
        validate_input(input_path)
        fingerprint = build_fingerprint(input_path, args.magic_read_bytes)
        output_dir.mkdir(parents=True, exist_ok=True)
        out_file = output_dir / "fingerprint.json"
        out_file.write_text(json.dumps(fingerprint, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(render_markdown(fingerprint))
        return 0
    except Exception as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
