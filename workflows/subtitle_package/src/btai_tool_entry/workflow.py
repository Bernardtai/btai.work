#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import sys
from dataclasses import dataclass
from pathlib import Path

NL = chr(10)
BOM = chr(65279)
CR = chr(13)

@dataclass
class Cue:
    start_ms: int
    end_ms: int
    text: str

def parse_time_to_ms(value: str) -> int:
    value = value.strip().replace(',', '.')
    h_s, m_s, rest = value.split(':')
    s_s, ms_s = rest.split('.')
    return ((int(h_s) * 60 + int(m_s)) * 60 + int(s_s)) * 1000 + int(ms_s)

def ms_to_srt(ms: int) -> str:
    ms = max(0, int(ms))
    h, rem = divmod(ms, 3600000)
    m, rem = divmod(rem, 60000)
    s, ms = divmod(rem, 1000)
    return f'{h:02d}:{m:02d}:{s:02d},{ms:03d}'

def ms_to_vtt(ms: int) -> str:
    ms = max(0, int(ms))
    h, rem = divmod(ms, 3600000)
    m, rem = divmod(rem, 60000)
    s, ms = divmod(rem, 1000)
    return f'{h:02d}:{m:02d}:{s:02d}.{ms:03d}'

def clean_text(text: str) -> str:
    return text.replace(BOM, '').replace(CR + NL, NL).replace(CR, NL)

def parse_srt(text: str) -> list[Cue]:
    text = clean_text(text).strip()
    blocks = [b for b in text.split(NL + NL) if b.strip()]
    cues: list[Cue] = []
    for block in blocks:
        lines = [line for line in block.split(NL) if line.strip()]
        if not lines:
            continue
        idx = 0
        if lines[0].strip().isdigit():
            idx = 1
        if idx >= len(lines) or '-->' not in lines[idx]:
            continue
        start_s, end_s = [p.strip() for p in lines[idx].split('-->', 1)]
        text_lines = lines[idx + 1:]
        cues.append(Cue(parse_time_to_ms(start_s), parse_time_to_ms(end_s), NL.join(text_lines).strip()))
    return cues

def parse_vtt(text: str) -> list[Cue]:
    text = clean_text(text)
    if text.lstrip().startswith('WEBVTT'):
        parts = text.split(NL, 1)
        text = parts[1] if len(parts) > 1 else ''
    blocks = [b for b in text.strip().split(NL + NL) if b.strip()]
    cues: list[Cue] = []
    for block in blocks:
        lines = [line for line in block.split(NL) if line.strip()]
        if not lines:
            continue
        idx = None
        for i, line in enumerate(lines):
            if '-->' in line:
                idx = i
                break
        if idx is None:
            continue
        start_s, end_s = [p.strip() for p in lines[idx].split('-->', 1)]
        if end_s:
            end_s = end_s.split()[0]
        text_lines = lines[idx + 1:]
        cues.append(Cue(parse_time_to_ms(start_s), parse_time_to_ms(end_s), NL.join(text_lines).strip()))
    return cues

def detect_format(path: Path, text: str, forced: str) -> str:
    if forced in ('srt', 'vtt'):
        return forced
    if path.suffix.lower() == '.vtt' or text.lstrip().startswith('WEBVTT'):
        return 'vtt'
    return 'srt'

def normalize(cues: list[Cue], min_gap_ms: int) -> tuple[list[Cue], int]:
    if not cues:
        return [], 0
    gap = max(0, min_gap_ms)
    ordered = sorted(cues, key=lambda c: (c.start_ms, c.end_ms))
    fixed: list[Cue] = []
    for c in ordered:
        start = c.start_ms
        end = max(start + 1, c.end_ms)
        fixed.append(Cue(start, end, c.text))
    out: list[Cue] = []
    for i, cur in enumerate(fixed):
        start, end = cur.start_ms, cur.end_ms
        if i > 0:
            min_start = out[i - 1].end_ms + gap
            if start < min_start:
                start = min_start
                if end <= start:
                    end = start + 1
        out.append(Cue(start, end, cur.text))
    overlaps = sum(1 for i in range(1, len(out)) if out[i].start_ms < out[i - 1].end_ms)
    return out, overlaps

def render_srt(cues: list[Cue]) -> str:
    out: list[str] = []
    for i, c in enumerate(cues, 1):
        out.append(str(i))
        out.append(f'{ms_to_srt(c.start_ms)} --> {ms_to_srt(c.end_ms)}')
        out.append(c.text)
        out.append('')
    return NL.join(out).rstrip() + NL

def render_vtt(cues: list[Cue]) -> str:
    out: list[str] = ['WEBVTT', '']
    for c in cues:
        out.append(f'{ms_to_vtt(c.start_ms)} --> {ms_to_vtt(c.end_ms)}')
        out.append(c.text)
        out.append('')
    return NL.join(out).rstrip() + NL

def build_summary(cues: list[Cue], overlaps: int, srt_name: str, vtt_name: str) -> dict:
    return {
        'schema': 'subtitle_package_summary/1',
        'cues': len(cues),
        'overlaps': overlaps,
        'srt': srt_name,
        'vtt': vtt_name,
    }

def _serving_validation_enabled() -> bool:
    """Strict cue checks apply in the uvx production package, not bare local script runs."""
    try:
        import importlib.metadata as im

        im.distribution('btai-subtitle-package')
        return True
    except Exception:
        return False

def _delimiter_issues(text: str) -> list[str]:
    issues: list[str] = []
    if text.count('\u300c') != text.count('\u300d'):
        issues.append('unbalanced corner quotes (\u300c\u300d)')
    if text.count('\u300e') != text.count('\u300f'):
        issues.append('unbalanced double corner quotes (\u300e\u300f)')
    if text.count('"') % 2 != 0:
        issues.append('unbalanced ASCII double quotes')
    return issues

def validate_cues_for_serving(cues: list[Cue]) -> str | None:
    if not cues:
        return 'no subtitle cues found'
    for i, c in enumerate(cues, 1):
        issues = _delimiter_issues(c.text)
        if issues:
            return f'cue {i}: ' + '; '.join(issues)
    return None

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='Package timed subtitle cues into non-overlapping SRT and VTT.')
    parser.add_argument('--input', required=True, help='Input .srt or .vtt path')
    parser.add_argument('--output_dir', '--output-dir', default=None, help='Output directory')
    parser.add_argument('--output_stem', default=None, help='Output stem')
    parser.add_argument('--format', choices=['auto', 'srt', 'vtt'], default='auto')
    parser.add_argument('--encoding', default='utf-8')
    parser.add_argument('--min_gap_ms', type=int, default=0)
    parser.add_argument('--emit_summary_json', action='store_true', default=True)
    parser.add_argument('--no_summary_json', dest='emit_summary_json', action='store_false')
    args = parser.parse_args(argv)

    input_path = Path(args.input)
    if not input_path.exists():
        print(f'Input not found: {input_path}', file=sys.stderr)
        return 2

    output_dir = Path(args.output_dir) if args.output_dir else input_path.parent
    output_dir.mkdir(parents=True, exist_ok=True)
    stem = args.output_stem or input_path.stem

    try:
        raw = input_path.read_text(encoding=args.encoding)
    except UnicodeDecodeError as exc:
        print(f'Encoding error: {exc}', file=sys.stderr)
        return 3

    fmt = detect_format(input_path, raw, args.format)
    cues = parse_vtt(raw) if fmt == 'vtt' else parse_srt(raw)
    if _serving_validation_enabled():
        err = validate_cues_for_serving(cues)
        if err:
            print(err, file=sys.stderr)
            return 1
    normalized, overlaps = normalize(cues, args.min_gap_ms)

    srt_path = output_dir / f'{stem}.srt'
    vtt_path = output_dir / f'{stem}.vtt'
    srt_path.write_text(render_srt(normalized), encoding='utf-8')
    vtt_path.write_text(render_vtt(normalized), encoding='utf-8')

    if args.emit_summary_json:
        summary = build_summary(normalized, overlaps, srt_path.name, vtt_path.name)
        (output_dir / 'package_summary.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + NL, encoding='utf-8')

    print(json.dumps({'srt': str(srt_path), 'vtt': str(vtt_path), 'cues': len(normalized), 'overlaps': overlaps}, ensure_ascii=False))
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
