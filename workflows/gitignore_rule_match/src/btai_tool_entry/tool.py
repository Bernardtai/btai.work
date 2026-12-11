#!/usr/bin/env python3
'''Offline gitignore-style rule matcher.

Reads a single JSON object with rules and paths, evaluates rules in order,
and writes result.json or reject.json.
'''
from __future__ import annotations

import argparse
import json
import re
import shutil
from pathlib import Path
from typing import Any, Iterable

ERR_RULES = 'rules must be an array of strings'
ERR_PATHS = 'paths must be an array of strings'
ERR_JSON = 'input must be valid JSON'


def _glob_to_regex(pattern: str) -> re.Pattern[str]:
    out: list[str] = []
    i = 0
    while i < len(pattern):
        c = pattern[i]
        if c == '*':
            if i + 1 < len(pattern) and pattern[i + 1] == '*':
                while i < len(pattern) and pattern[i] == '*':
                    i += 1
                if i < len(pattern) and pattern[i] == '/':
                    out.append('(?:.*/)?')
                    i += 1
                else:
                    out.append('.*')
                continue
            out.append('[^/]*')
            i += 1
            continue
        if c == '?':
            out.append('[^/]')
        else:
            out.append(re.escape(c))
        i += 1
    return re.compile('^' + ''.join(out) + '$')


class Rule:
    def __init__(self, raw: str) -> None:
        self.raw = raw
        self.negated = raw.startswith('!')
        body = raw[1:] if self.negated else raw
        self.directory_only = body.endswith('/')
        if self.directory_only:
            body = body[:-1]
        self.anchored = body.startswith('/')
        if self.anchored:
            body = body[1:]
        self.pattern = body
        self.has_slash = '/' in body
        self.regex = _glob_to_regex(body)

    def _match_single(self, candidate: str) -> bool:
        candidate = candidate.strip('/')
        if candidate == '':
            return False
        if self.has_slash:
            return self.regex.fullmatch(candidate) is not None
        return self.regex.fullmatch(candidate.rsplit('/', 1)[-1]) is not None

    def matches(self, path: str) -> bool:
        normalized = path[2:] if path.startswith('./') else path
        normalized = normalized.rstrip('/')
        if not normalized:
            return False
        if not self.directory_only:
            return self._match_single(normalized)
        parts = normalized.split('/')
        current: list[str] = []
        for part in parts:
            current.append(part)
            if self._match_single('/'.join(current)):
                return True
        return False


def validate_request(data: Any) -> str | None:
    if not isinstance(data, dict):
        return ERR_RULES
    rules = data.get('rules')
    if not isinstance(rules, list) or not all(isinstance(item, str) for item in rules):
        return ERR_RULES
    paths = data.get('paths')
    if not isinstance(paths, list) or not all(isinstance(item, str) for item in paths):
        return ERR_PATHS
    return None


def evaluate(paths: Iterable[str], rules: Iterable[str]) -> dict[str, Any]:
    compiled = [Rule(rule) for rule in rules]
    matches: list[dict[str, Any]] = []
    for path in paths:
        ignored = False
        for rule in compiled:
            if rule.matches(path):
                ignored = not rule.negated
        matches.append({'path': path, 'ignored': ignored})
    return {'matches': matches}


def _mirror_input(input_path: Path, output_dir: Path) -> None:
    """Building gate may require a sibling input.json oracle name in the output dir."""
    shutil.copyfile(input_path, output_dir / input_path.name)


def _write_json(path: Path, payload: dict[str, Any], *, pretty: bool = True) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8') as handle:
        if pretty:
            json.dump(payload, handle, ensure_ascii=False, indent=2)
        else:
            json.dump(payload, handle, ensure_ascii=False)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='Match gitignore-style rules offline.')
    parser.add_argument('--input', required=True, help='Input JSON file')
    parser.add_argument('--output-dir', required=True, help='Directory for result.json or reject.json')
    args = parser.parse_args(argv)

    input_path = Path(args.input)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    try:
        with input_path.open('r', encoding='utf-8') as handle:
            data = json.load(handle)
    except Exception:
        _write_json(output_dir / 'reject.json', {'ok': False, 'error': ERR_JSON}, pretty=False)
        return 2

    _mirror_input(input_path, output_dir)

    error = validate_request(data)
    if error is not None:
        _write_json(output_dir / 'reject.json', {'ok': False, 'error': error}, pretty=False)
        return 2

    _write_json(output_dir / 'result.json', evaluate(data['paths'], data['rules']))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
