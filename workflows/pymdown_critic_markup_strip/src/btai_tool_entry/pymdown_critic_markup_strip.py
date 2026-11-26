#!/usr/bin/env python3
'''Strip CriticMarkup from doc.md using accept-mode pymdown-extensions conventions.

Offline only. Produces stripped.md.
'''
from __future__ import annotations
import argparse
import json
import re
import sys
from pathlib import Path

REJECT_EMPTY = "Input file is empty or not usable"

CRITIC_SUB = re.compile(r'\{\~\~(?P<old>.*?)\~\>(?P<new>.*?)\~\~\}', re.DOTALL)
CRITIC_ADD = re.compile(r'\{\+\+(?P<content>.*?)\+\+\}', re.DOTALL)
CRITIC_DEL = re.compile(r'\{\-\-(?P<content>.*?)\-\-\}', re.DOTALL)
CRITIC_HIGHLIGHT = re.compile(r'\{\=\=(?P<content>.*?)\=\=\}', re.DOTALL)
CRITIC_COMMENT = re.compile(r'\{\>\>(?P<content>.*?)\<\<\}', re.DOTALL)


def find_doc_md(input_path: Path) -> Path:
    if input_path.is_file():
        return input_path
    if input_path.is_dir():
        candidate = input_path / 'doc.md'
        if candidate.is_file():
            return candidate
        raise FileNotFoundError(f'doc.md not found in directory: {input_path}')
    raise FileNotFoundError(f'input path not found: {input_path}')


def input_unusable(path: Path) -> bool:
    if not path.is_file():
        return True
    try:
        raw = path.read_bytes()
    except OSError:
        return True
    if not raw.strip():
        return True
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return True
    return not text.strip()


def write_reject(out_dir: Path, message: str) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    reject_path = out_dir / "reject.json"
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        doc = {"error": message, "ok": False}
        reject_path.write_text(
            json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )
    return reject_path


def strip_critic_markup(text: str) -> str:
    previous = None
    current = text
    for _ in range(20):
        if current == previous:
            break
        previous = current
        current = CRITIC_SUB.sub(lambda m: m.group('new'), current)
        current = CRITIC_ADD.sub(lambda m: m.group('content'), current)
        current = CRITIC_DEL.sub('', current)
        current = CRITIC_HIGHLIGHT.sub(lambda m: m.group('content'), current)
        current = CRITIC_COMMENT.sub('', current)
    return current


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='Strip CriticMarkup from doc.md to stripped.md.')
    parser.add_argument('input', help='Path to doc.md or a directory containing doc.md.')
    parser.add_argument('--output-dir', default='.', help='Directory where stripped.md is written.')
    args = parser.parse_args(argv)
    input_path = Path(args.input)
    output_dir = Path(args.output_dir)

    try:
        source = find_doc_md(input_path)
    except FileNotFoundError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2

    if input_unusable(source):
        reject_path = write_reject(output_dir, REJECT_EMPTY)
        print(reject_path)
        return 0

    raw = source.read_text(encoding="utf-8")
    stripped = strip_critic_markup(raw)
    output_dir.mkdir(parents=True, exist_ok=True)
    target = output_dir / "stripped.md"
    target.write_text(stripped, encoding="utf-8")
    print(target)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
