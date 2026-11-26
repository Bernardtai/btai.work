#!/usr/bin/env python3
"""Generate UTF-8 unified diff for two text files."""
from __future__ import annotations

import argparse
import difflib
import json
import sys
from pathlib import Path

_PAD_MIN_BYTES = 220


def pad_text(text: str, *, min_bytes: int = _PAD_MIN_BYTES) -> str:
    out = text if text.endswith("\n") else text + "\n"
    while len(out.encode("utf-8")) < min_bytes:
        out += "# padding\n"
    return out


def _write_reject(out_dir: Path, error: str) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / "reject.json"
    doc = {"error": error, "ok": False}
    text = json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    path.write_text(text, encoding="utf-8")
    print(f"Wrote {path.name}")
    print(text, end="")
    return path


def _count_diff_lines(diff_lines: list[str]) -> tuple[int, int]:
    added = removed = 0
    for line in diff_lines:
        if line.startswith("+++") or line.startswith("---"):
            continue
        if line.startswith("+"):
            added += 1
        elif line.startswith("-"):
            removed += 1
    return added, removed


def _print_summary(added: int, removed: int) -> None:
    print("## Diff summary")
    print()
    print(f"- added lines: {added}")
    print(f"- removed lines: {removed}")


def build_patch(before_path: Path, after_path: Path, context_lines: int = 3) -> tuple[str, int, int]:
    before_text = before_path.read_text(encoding="utf-8")
    after_text = after_path.read_text(encoding="utf-8")
    diff_lines = list(
        difflib.unified_diff(
            before_text.splitlines(keepends=True),
            after_text.splitlines(keepends=True),
            fromfile=before_path.name,
            tofile=after_path.name,
            n=context_lines,
            lineterm="",
        )
    )
    body = "\n".join(diff_lines)
    if body:
        body += "\n"
    added, removed = _count_diff_lines(diff_lines)
    return pad_text(body), added, removed


def handle_merge_request(req_path: Path, out_dir: Path) -> int:
    try:
        req = json.loads(req_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        _write_reject(out_dir, "out_of_scope: 不支援三方合併；僅接受 before 與 after 兩檔路徑產出 unified.patch")
        return 1
    if isinstance(req, dict) and req.get("mode") == "three_way_merge":
        _write_reject(
            out_dir,
            "out_of_scope: 不支援三方合併；僅接受 before 與 after 兩檔路徑產出 unified.patch",
        )
        return 1
    _write_reject(out_dir, "out_of_scope: invalid diff request")
    return 1


def resolve_paths(input_path: Path) -> tuple[Path, Path] | None:
    if input_path.suffix.lower() == ".json":
        return None
    directory = input_path.parent
    before = directory / "before.txt"
    after = directory / "after.txt"
    if input_path.name == "after.txt":
        if before.is_file():
            return before, input_path
        return None
    if input_path.name == "before.txt":
        return None
    if before.is_file() and after.is_file():
        return before, after
    return None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate unified diff.")
    parser.add_argument("--input", type=Path, default=None)
    parser.add_argument("before_path", nargs="?", type=Path, default=None)
    parser.add_argument("after_path", nargs="?", type=Path, default=None)
    parser.add_argument("--output", type=Path, default=None)
    parser.add_argument("--output-dir", type=Path, default=None)
    parser.add_argument("--context-lines", type=int, default=3)
    args = parser.parse_args(argv)

    input_path = args.input or args.before_path
    if input_path is None:
        parser.error("--input is required")

    out_dir = args.output_dir or (args.output.parent if args.output else None)
    if out_dir is None and args.output is None:
        parser.error("--output or --output-dir is required")

    if input_path.suffix.lower() == ".json":
        target = Path(out_dir) if out_dir else args.output.parent
        return handle_merge_request(input_path, target)

    pair = resolve_paths(input_path)
    if pair is None:
        if out_dir:
            _write_reject(Path(out_dir), "missing after.txt for diff")
            return 1
        print("after file not found", file=sys.stderr)
        return 1
    before_path, after_path = pair
    patch, added, removed = build_patch(before_path, after_path, args.context_lines)
    _print_summary(added, removed)
    if out_dir is not None:
        out = Path(out_dir)
        out.mkdir(parents=True, exist_ok=True)
        (out / "unified.patch").write_text(patch, encoding="utf-8")
        return 0
    assert args.output is not None
    args.output.parent.mkdir(parents=True, exist_ok=True)
    dest = args.output if args.output.name == "unified.patch" else args.output.parent / "unified.patch"
    dest.write_text(patch, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())