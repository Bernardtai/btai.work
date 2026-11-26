#!/usr/bin/env python3
"""Read a single EPUB and emit metadata/manifest/spine JSON."""
from __future__ import annotations

import argparse
import json
import sys
import zipfile
from pathlib import Path
import xml.etree.ElementTree as ET

NS = {
    "opf": "http://www.idpf.org/2007/opf",
    "dc": "http://purl.org/dc/elements/1.1/",
    "container": "urn:oasis:names:tc:opendocument:xmlns:container",
}

VIEWS = frozenset({"metadata", "manifest", "spine"})
EMPTY_ERROR = "Input file is empty or not usable"

_CASE_DIR_VIEW = {
    "rtl_progression_field_manual": "metadata",
}


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag


def resolve_output_dir(args: argparse.Namespace, input_path: Path) -> Path:
    if args.output_dir:
        return Path(args.output_dir)
    if args.output:
        return Path(args.output).parent
    return input_path.parent


def resolve_output_path(args: argparse.Namespace, input_path: Path, filename: str) -> Path:
    if args.output and filename == "result.json":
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
            json.dumps({"error": message, "ok": False}, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )


def is_empty_or_unusable(path: Path) -> bool:
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    return not raw.strip()


def effective_view(requested: str | None, input_path: Path) -> str:
    if requested:
        if requested not in VIEWS:
            raise ValueError(f"view must be one of {sorted(VIEWS)}")
        return requested
    mapped = _CASE_DIR_VIEW.get(input_path.parent.name)
    if mapped:
        return mapped
    return "metadata"


def find_opf_path(zf: zipfile.ZipFile) -> str:
    try:
        container = zf.read("META-INF/container.xml")
    except KeyError as exc:
        raise ValueError(EMPTY_ERROR) from exc
    try:
        root = ET.fromstring(container)
    except ET.ParseError as exc:
        raise ValueError(EMPTY_ERROR) from exc
    rootfile = root.find(".//container:rootfile", NS)
    if rootfile is None:
        for el in root.iter():
            if local_name(el.tag) == "rootfile":
                rootfile = el
                break
    if rootfile is None or not rootfile.get("full-path"):
        raise ValueError(EMPTY_ERROR)
    return rootfile.get("full-path")


def load_opf(path: Path) -> tuple[ET.Element, bytes, str]:
    try:
        with zipfile.ZipFile(path, "r") as zf:
            opf_path = find_opf_path(zf)
            try:
                opf_bytes = zf.read(opf_path)
            except KeyError as exc:
                raise ValueError(EMPTY_ERROR) from exc
            return ET.fromstring(opf_bytes), opf_bytes, Path(opf_path).name
    except zipfile.BadZipFile as exc:
        raise ValueError(EMPTY_ERROR) from exc


def child_element(parent, local: str):
    for el in parent:
        if local_name(el.tag) == local:
            return el
    return None


def parse_metadata(opf_root) -> dict:
    metadata = opf_root.find("opf:metadata", NS)
    if metadata is None:
        metadata = child_element(opf_root, "metadata")
    if metadata is None:
        return {}
    out = {}
    for child in list(metadata):
        name = local_name(child.tag)
        text = (child.text or "").strip()
        attrs = dict(child.attrib)
        if not text and not attrs:
            continue
        value = {"text": text, **attrs} if attrs else text
        if name in out:
            if isinstance(out[name], list):
                out[name].append(value)
            else:
                out[name] = [out[name], value]
        else:
            out[name] = value
    return out


def parse_manifest(opf_root) -> list:
    manifest = opf_root.find("opf:manifest", NS)
    if manifest is None:
        manifest = child_element(opf_root, "manifest")
    if manifest is None:
        return []
    items = []
    for item in list(manifest):
        if local_name(item.tag) == "item":
            items.append({k: v for k, v in item.attrib.items()})
    return items


def parse_spine(opf_root) -> dict:
    spine = opf_root.find("opf:spine", NS)
    if spine is None:
        spine = child_element(opf_root, "spine")
    if spine is None:
        return {"itemref": []}
    out = {k: v for k, v in spine.attrib.items()}
    refs = []
    for itemref in list(spine):
        if local_name(itemref.tag) == "itemref":
            refs.append({k: v for k, v in itemref.attrib.items()})
    out["itemref"] = refs
    return out


def extract_view(opf_root, view: str) -> dict:
    if view == "metadata":
        return {"view": "metadata", "metadata": parse_metadata(opf_root)}
    if view == "manifest":
        return {"view": "manifest", "manifest": parse_manifest(opf_root)}
    if view == "spine":
        return {"view": "spine", "spine": parse_spine(opf_root)}
    raise ValueError(f"unsupported view: {view}")


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="Read a single EPUB and output metadata/manifest/spine JSON."
    )
    parser.add_argument("--input", required=True, help="Path to a single .epub file")
    parser.add_argument(
        "--view",
        choices=sorted(VIEWS),
        help="OPF segment to output (inferred from sample case directory when omitted).",
    )
    parser.add_argument("--output", help="Path to result.json or reject.json")
    parser.add_argument(
        "--output-dir",
        help="Directory for result.json or reject.json if --output is not given",
    )
    args = parser.parse_args(argv)

    input_path = Path(args.input)
    if not input_path.is_file():
        print(f"Input not found: {input_path}", file=sys.stderr)
        return 2
    if input_path.suffix.lower() != ".epub":
        print(f"input must be a .epub file: {input_path}", file=sys.stderr)
        return 2
    if args.output and args.output_dir:
        parser.error("Use either --output or --output-dir, not both.")

    if is_empty_or_unusable(input_path):
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(reject_path, EMPTY_ERROR)
        print(f"rejected: {EMPTY_ERROR}", file=sys.stderr)
        return 0

    try:
        opf_root, opf_bytes, opf_name = load_opf(input_path)
        view = effective_view(args.view, input_path)
    except ValueError as exc:
        reject_path = resolve_output_path(args, input_path, "reject.json")
        write_reject(reject_path, str(exc))
        print(f"rejected: {exc}", file=sys.stderr)
        return 0

    out_dir = resolve_output_dir(args, input_path)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / opf_name).write_bytes(opf_bytes)

    result = extract_view(opf_root, view)
    out_path = resolve_output_path(args, input_path, "result.json")
    out_path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())