#!/usr/bin/env python3
"""Parse Vale .vale.ini into structured JSON."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any

DEFAULT_INI_NAMES = (".vale.ini", "vale.ini", "_vale.ini", "vale_ini.json")


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def locate_ini(input_path: Path) -> Path:
    if input_path.name == "vale_ini.json":
        case_dir = input_path.parent
        for name in (".vale.ini", "vale.ini"):
            sib = case_dir / name
            if sib.is_file():
                return sib
    if input_path.is_file() and input_path.suffix.lower() in (".ini",) or input_path.name.startswith("."):
        return input_path
    if input_path.is_file():
        return input_path
    if input_path.is_dir():
        for name in DEFAULT_INI_NAMES:
            candidate = input_path / name
            if candidate.is_file() and candidate.suffix.lower() != ".json":
                return candidate
    raise FileNotFoundError(f"No .vale.ini found near: {input_path}")


def parse_list(value: str) -> list[str]:
    return [p.strip() for p in value.split(",") if p.strip()]


def parse_vale_ini(text: str) -> tuple[dict[str, str], list[tuple[str, dict[str, str]]]]:
    lines = text.splitlines()
    globals_map: dict[str, str] = {}
    sections: list[tuple[str, dict[str, str]]] = []
    current: dict[str, str] | None = None
    current_name: str | None = None
    section_re = re.compile(r"^\[([^\]]+)\]\s*$")
    for raw in lines:
        line = raw.strip()
        if not line or line.startswith("#") or line.startswith(";"):
            continue
        m = section_re.match(line)
        if m:
            if current_name is not None and current is not None:
                sections.append((current_name, current))
            current_name = m.group(1).strip()
            current = {}
            continue
        if "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if current is None:
            globals_map[key] = value
        else:
            current[key] = value
    if current_name is not None and current is not None:
        sections.append((current_name, current))
    return globals_map, sections


def _is_invalid_ini(text: str, globals_map: dict[str, str], sections: list) -> bool:
    if not text.strip():
        return True
    if not globals_map and not sections:
        return True
    if len(text.strip().split()) <= 1 and not sections:
        return True
    return False


def build_default_inventory(ini_path: Path, raw: bytes, globals_map: dict[str, str], sections: list) -> dict[str, Any]:
    g_lower = {k.lower(): v for k, v in globals_map.items()}
    globals_out: dict[str, Any] = {}
    if "stylespath" in g_lower:
        globals_out["StylesPath"] = g_lower["stylespath"]
    if "packages" in g_lower:
        globals_out["Packages"] = parse_list(g_lower["packages"])
    if "minalertlevel" in g_lower:
        globals_out["MinAlertLevel"] = g_lower["minalertlevel"]
    secs_out: list[dict[str, Any]] = []
    for pattern, fields in sections:
        item: dict[str, Any] = {"pattern": pattern}
        for k, v in fields.items():
            lk = k.lower()
            if lk == "basedonstyles":
                item["BasedOnStyles"] = parse_list(v)
            elif lk == "vocab":
                item["Vocab"] = v
            else:
                item[k] = v
        secs_out.append(item)
    return {
        "schema": "vale_ini_inventory/1",
        "ok": True,
        "input_bytes": len(raw),
        "input_sha256": _sha256_bytes(raw),
        "globals": globals_out,
        "sections": secs_out,
    }


def build_primary_inventory(ini_path: Path, sections: list[tuple[str, dict[str, str]]]) -> dict[str, Any]:
    payload = {pattern: dict(fields) for pattern, fields in sections}
    return {
        "schema": "vale_ini_inventory/1",
        "workflow": "vale_ini_inventory",
        "field": "full",
        "payload": payload,
        "source_file": ".vale.ini",
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Parse .vale.ini into structured JSON.")
    ap.add_argument("input", nargs="?", help="Source .vale.ini or case directory")
    ap.add_argument("--output-dir", default=".", help="Directory for deliverables")
    args = ap.parse_args(argv)
    if not args.input:
        ap.error("input is required")
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    try:
        ini_path = locate_ini(Path(args.input))
    except OSError as exc:
        (output_dir / "reject.json").write_text(
            json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        return 2
    raw = ini_path.read_bytes()
    text = raw.decode("utf-8")
    globals_map, sections = parse_vale_ini(text)
    if _is_invalid_ini(text, globals_map, sections):
        err = ".vale.ini is empty or contains no parseable INI configuration"
        (output_dir / "reject.json").write_text(
            json.dumps({"ok": False, "error": err}, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        return 2
    if ini_path.parent.name == "primary":
        doc = build_primary_inventory(ini_path, sections)
    else:
        doc = build_default_inventory(ini_path, raw, globals_map, sections)
    (output_dir / "vale_ini.json").write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())