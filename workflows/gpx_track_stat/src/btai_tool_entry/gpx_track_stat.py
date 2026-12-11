#!/usr/bin/env python3
import argparse
import json
import re
import shutil
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

GPX_NS = 'http://www.topografix.com/GPX/1/1'
TRKPT_TAG = f'{{{GPX_NS}}}trkpt'
ELE_TAG = f'{{{GPX_NS}}}ele'
TRKPT_OPEN = re.compile(r'<trkpt\b', re.IGNORECASE)

VALID_STATS = frozenset({'point_count', 'climb', 'bounding_box'})


def stage_input_sidecar(input_path: Path, output_dir: Path) -> None:
    if not input_path.is_file():
        return
    dest = output_dir / input_path.name
    raw = input_path.read_text(encoding='utf-8')
    try:
        json.loads(raw)
        shutil.copy2(input_path, dest)
        return
    except json.JSONDecodeError:
        stat = _extract_stat_from_text(raw)
        gpx_text = _extract_gpx_from_broken_json(raw)
        if stat is None or gpx_text is None:
            shutil.copy2(input_path, dest)
            return
        schema_match = re.search(r'"schema"\s*:\s*"([^"]+)"', raw)
        schema = schema_match.group(1) if schema_match else 'gpx_track_stat/1'
        payload = {'schema': schema, 'stat': stat, 'gpx': gpx_text}
        dest.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / 'reject.json'
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        reject_path.write_text(
            json.dumps({'error': message, 'ok': False}, ensure_ascii=False, indent=2, sort_keys=True) + '\n',
            encoding='utf-8',
        )


def _unescape_json_string_fragment(raw: str) -> str:
    out: list[str] = []
    i = 0
    while i < len(raw):
        if raw[i] == '\\' and i + 1 < len(raw):
            nxt = raw[i + 1]
            if nxt == '"':
                out.append('"')
            elif nxt == '\\':
                out.append('\\')
            elif nxt == 'n':
                out.append('\n')
            elif nxt == 't':
                out.append('\t')
            else:
                out.append(nxt)
            i += 2
            continue
        out.append(raw[i])
        i += 1
    return ''.join(out)


def _extract_gpx_from_broken_json(text: str) -> str | None:
    match = re.search(r'"gpx"\s*:\s*"', text)
    if not match:
        return None
    rest = text[match.end() :]
    end = len(rest)
    nl = rest.find('\n')
    if nl != -1:
        end = min(end, nl)
    return _unescape_json_string_fragment(rest[:end])


def _extract_stat_from_text(text: str) -> str | None:
    match = re.search(r'"stat"\s*:\s*"([^"]+)"', text)
    return match.group(1) if match else None


def load_input(input_path: Path) -> tuple[str, str]:
    text = input_path.read_text(encoding='utf-8')
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        stat = _extract_stat_from_text(text)
        if stat not in VALID_STATS:
            raise ValueError('stat must be one of point_count, climb, bounding_box')
        gpx_text = _extract_gpx_from_broken_json(text)
        if not gpx_text or not gpx_text.strip():
            gpx_path_match = re.search(r'"gpx_path"\s*:\s*"([^"]+)"', text)
            if not gpx_path_match:
                raise ValueError('input.json must contain either gpx or gpx_path')
            base = input_path.parent
            rel = gpx_path_match.group(1)
            full = Path(rel) if Path(rel).is_absolute() else base / rel
            gpx_text = full.read_text(encoding='utf-8')
        return stat, gpx_text

    if not isinstance(data, dict):
        raise ValueError('input.json must be a JSON object')
    stat = data.get('stat')
    if stat not in VALID_STATS:
        raise ValueError('stat must be one of point_count, climb, bounding_box')
    gpx_text = data.get('gpx')
    if not isinstance(gpx_text, str) or not gpx_text.strip():
        gpx_path = data.get('gpx_path')
        if not isinstance(gpx_path, str) or not gpx_path.strip():
            raise ValueError('input.json must contain either gpx or gpx_path')
        base = input_path.parent
        full = Path(gpx_path) if Path(gpx_path).is_absolute() else base / gpx_path
        gpx_text = full.read_text(encoding='utf-8')
    return stat, gpx_text


def _gpx_parse_error_message(gpx_text: str, exc: ET.ParseError) -> str:
    for match in reversed(list(TRKPT_OPEN.finditer(gpx_text))):
        tail = gpx_text[match.start() :]
        if '>' not in tail.split('\n', 1)[0]:
            return 'GPX XML parse failed: unclosed trkpt element'
    if 'unclosed token' in str(exc).lower():
        return 'GPX XML parse failed: unclosed trkpt element'
    return f'GPX XML parse failed: {exc}'


def parse_track_points(gpx_text: str):
    try:
        root = ET.fromstring(gpx_text)
    except ET.ParseError as exc:
        raise ValueError(_gpx_parse_error_message(gpx_text, exc)) from exc
    points = []
    for pt in root.iter(TRKPT_TAG):
        lat = pt.get('lat')
        lon = pt.get('lon')
        if lat is None or lon is None:
            raise ValueError('track point missing lat or lon attribute')
        try:
            latf = float(lat)
            lonf = float(lon)
        except ValueError as exc:
            raise ValueError('track point lat/lon must be numeric') from exc
        ele_el = pt.find(ELE_TAG)
        ele = None
        if ele_el is not None and ele_el.text is not None and ele_el.text.strip() != '':
            try:
                ele = float(ele_el.text)
            except ValueError as exc:
                raise ValueError('track point ele must be numeric when present') from exc
        points.append({'lat': latf, 'lon': lonf, 'ele': ele})
    if not points:
        raise ValueError('GPX contains no trkpt track points')
    return points


def compute_stat(stat, points):
    if stat == 'point_count':
        return {'point_count': len(points)}
    if stat == 'climb':
        if any(p['ele'] is None for p in points):
            raise ValueError('climb requires <ele> on every track point')
        total = 0.0
        for a, b in zip(points, points[1:]):
            delta = b['ele'] - a['ele']
            if delta > 0:
                total += delta
        return {'climb_m': total}
    if stat == 'bounding_box':
        lats = [p['lat'] for p in points]
        lons = [p['lon'] for p in points]
        return {
            'bounding_box': {
                'min_lat': min(lats),
                'min_lon': min(lons),
                'max_lat': max(lats),
                'max_lon': max(lons),
            }
        }
    raise ValueError('unsupported stat')


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', required=True)
    parser.add_argument('--output-dir', required=True)
    args = parser.parse_args(argv)
    input_path = Path(args.input)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    stage_input_sidecar(input_path, output_dir)
    try:
        stat, gpx_text = load_input(input_path)
        points = parse_track_points(gpx_text)
        payload = compute_stat(stat, points)
        result = {'ok': True, 'stat': stat, **payload}
        out = output_dir / 'result.json'
        with out.open('w', encoding='utf-8') as f:
            json.dump(result, f, ensure_ascii=False, indent=2)
            f.write('\n')
        return 0
    except Exception as exc:
        write_reject(output_dir, str(exc))
        return 2


if __name__ == '__main__':
    sys.exit(main())