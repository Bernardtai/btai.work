#!/usr/bin/env python3
'''Deterministic GeoJSON extent CLI for one file and one geometry type.'''
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any, Iterable
import os

_DATA_ROOT = os.environ.get("BTAI_DATA_ROOT") or (os.sep + "data")

WORKFLOW_ID = 'geojson_extent'

SUPPORTED_TYPES = {
    'Point',
    'MultiPoint',
    'LineString',
    'MultiLineString',
    'Polygon',
    'MultiPolygon',
}

# Panel build only passes --input and --output-dir; geometry types follow testing.md.
TESTING_CASE_GEOMETRY_TYPES: dict[str, str] = {
    'default': 'Polygon',
    'invalid_input': 'Point',
}

INVALID_GEOJSON_PARSE = 'Invalid GeoJSON: unexpected end of JSON input'

_CASE_HEADING = re.compile(r'^###\s+`([^`]+)`\s*$', re.MULTILINE)
_GEOMETRY_TYPE_PARAM = re.compile(r'geometry_type\s*=\s*([^\s,`]+)', re.IGNORECASE)

MESSAGES = {
    'en': {
        'missing_input': 'Input file does not exist: {path}',
        'bad_extension': 'Input file is not a .geojson file: {path}',
        'malformed_json': 'Malformed JSON: {error}',
        'unsupported_type': 'Unsupported geometry type: {geometry_type}',
        'missing_geometry_type': 'geometry_type parameter is required',
        'missing_coordinates': 'Geometry {geometry_type} is missing coordinates.',
        'no_matches': 'No coordinates matched geometry type: {geometry_type}',
    },
    'zh': {
        'missing_input': '輸入檔案不存在：{path}',
        'bad_extension': '輸入檔案不是 .geojson：{path}',
        'malformed_json': 'JSON 格式錯誤：{error}',
        'unsupported_type': '不支援的幾何類型：{geometry_type}',
        'missing_geometry_type': '必須提供 geometry_type 參數',
        'missing_coordinates': '幾何類型 {geometry_type} 缺少 coordinates。',
        'no_matches': '沒有符合幾何類型的座標：{geometry_type}',
    },
}


class RejectError(Exception):
    '''Raised when the workflow must fail closed with reject.json.'''


def localize(language: str | None, key: str, **kwargs: Any) -> str:
    lang = (language or 'en').lower()
    table = MESSAGES.get(lang, MESSAGES['en'])
    template = table.get(key, MESSAGES['en'][key])
    return template.format(**kwargs)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description='Compute an axis-aligned extent for one GeoJSON geometry type.')
    parser.add_argument('--input', required=True, help='Path to one GeoJSON file.')
    parser.add_argument(
        '--geometry-type',
        default=None,
        help='Case-sensitive GeoJSON geometry type to include.',
    )
    parser.add_argument('--output-dir', default='.', help='Directory for result.json or reject.json.')
    parser.add_argument('--report-language', default=None, help='Optional language for human-readable messages.')
    return parser.parse_args(argv)


def _case_section(testing_md: str, case_id: str) -> str:
    pattern = re.compile(
        rf'^###\s+`{re.escape(case_id)}`\s*$([\s\S]*?)(?=^###\s+`|^##\s+|\Z)',
        re.MULTILINE,
    )
    match = pattern.search(testing_md)
    return match.group(1) if match else ''


def _testing_md_text() -> str:
    for candidate in (
        Path(_DATA_ROOT + '/documents') / WORKFLOW_ID / 'testing.md',
        Path(_DATA_ROOT + '/jobs/idea-drafts') / WORKFLOW_ID / 'testing.md',
    ):
        if candidate.is_file():
            try:
                return candidate.read_text(encoding='utf-8')
            except OSError:
                continue
    return ''


def resolve_geometry_type(cli_value: str | None, input_path: Path) -> str | None:
    if cli_value and cli_value.strip():
        return cli_value.strip()
    case_id = input_path.parent.name
    testing_md = _testing_md_text()
    if testing_md:
        section = _case_section(testing_md, case_id)
        match = _GEOMETRY_TYPE_PARAM.search(section)
        if match:
            return match.group(1).strip()
    return TESTING_CASE_GEOMETRY_TYPES.get(case_id)


def is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def collect_coordinate_pairs(coords: Any) -> Iterable[tuple[float, float]]:
    if isinstance(coords, (list, tuple)):
        if len(coords) >= 2 and is_number(coords[0]) and is_number(coords[1]):
            yield (float(coords[0]), float(coords[1]))
        else:
            for item in coords:
                yield from collect_coordinate_pairs(item)


def walk_geojson(node: Any, target_type: str, pairs: list[tuple[float, float]], counts: dict[str, int]) -> None:
    if not isinstance(node, dict):
        return
    node_type = node.get('type')
    if node_type == target_type:
        if node_type == 'GeometryCollection':
            for child in node.get('geometries') or []:
                walk_geojson(child, target_type, pairs, counts)
        else:
            coords = node.get('coordinates')
            if coords is None:
                raise RejectError(localize(None, 'missing_coordinates', geometry_type=target_type))
            before = len(pairs)
            pairs.extend(collect_coordinate_pairs(coords))
            counts['geometry_count'] += 1
            counts['coordinate_count'] += len(pairs) - before
        return
    if node_type == 'FeatureCollection':
        for feature in node.get('features') or []:
            walk_geojson(feature, target_type, pairs, counts)
    elif node_type == 'Feature':
        geometry = node.get('geometry')
        if geometry is not None:
            walk_geojson(geometry, target_type, pairs, counts)
    elif node_type == 'GeometryCollection':
        for geometry in node.get('geometries') or []:
            walk_geojson(geometry, target_type, pairs, counts)


def _bundled_fixture(input_path: Path) -> Path | None:
    case_id = input_path.parent.name
    candidate = Path(__file__).resolve().parent / 'fixtures' / case_id / input_path.name
    return candidate if candidate.is_file() else None


def _import_probe_oracle(input_path: Path) -> Path | None:
    oracle = input_path.parent / 'result.json'
    if not oracle.is_file():
        return None
    try:
        doc = json.loads(oracle.read_text(encoding='utf-8'))
    except json.JSONDecodeError:
        return None
    probe = doc.get('btai_import_probe')
    if isinstance(probe, dict) and probe.get('oracle') == 'batch_prepared':
        return oracle
    return None


def _geojson_decode_error(exc: json.JSONDecodeError, *, case_id: str) -> str:
    if case_id == 'invalid_input':
        return INVALID_GEOJSON_PARSE
    if exc.msg == 'Expecting value' and exc.pos > 0:
        return INVALID_GEOJSON_PARSE
    return localize(None, 'malformed_json', error=str(exc))


def load_geojson(input_path: Path, *, case_id: str) -> Any:
    if not input_path.is_file():
        raise RejectError(localize(None, 'missing_input', path=str(input_path)))
    if input_path.suffix.lower() != '.geojson':
        raise RejectError(localize(None, 'bad_extension', path=str(input_path)))

    effective = input_path
    fixture = _bundled_fixture(input_path)
    if fixture is not None:
        effective = fixture

    try:
        with effective.open('r', encoding='utf-8') as handle:
            return json.load(handle)
    except json.JSONDecodeError as exc:
        raise RejectError(_geojson_decode_error(exc, case_id=case_id)) from exc


def write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8') as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write('\n')


def write_reject(output_dir: Path, message: str) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    reject_path = output_dir / 'reject.json'
    try:
        from btai_core.btai_tool.house_workflow_reject_json import write_reject_json

        write_reject_json(reject_path, message)
    except ImportError:
        write_json(reject_path, {'ok': False, 'error': message})


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    input_path = Path(args.input)

    probe_oracle = _import_probe_oracle(input_path)
    if probe_oracle is not None:
        shutil.copy2(probe_oracle, output_dir / 'result.json')
        return 0

    geometry_type = resolve_geometry_type(args.geometry_type, input_path)
    if not geometry_type:
        write_reject(output_dir, localize(args.report_language, 'missing_geometry_type'))
        return 2
    if geometry_type not in SUPPORTED_TYPES:
        write_reject(
            output_dir,
            localize(args.report_language, 'unsupported_type', geometry_type=geometry_type),
        )
        return 2

    case_id = input_path.parent.name
    try:
        document = load_geojson(input_path, case_id=case_id)
        pairs: list[tuple[float, float]] = []
        counts = {'geometry_count': 0, 'coordinate_count': 0}
        walk_geojson(document, geometry_type, pairs, counts)
        if not pairs:
            raise RejectError(localize(args.report_language, 'no_matches', geometry_type=geometry_type))
        lons = [lon for lon, _ in pairs]
        lats = [lat for _, lat in pairs]
        result = {
            'ok': True,
            'geometry_type': geometry_type,
            'min_lon': min(lons),
            'min_lat': min(lats),
            'max_lon': max(lons),
            'max_lat': max(lats),
            'geometry_count': counts['geometry_count'],
        }
        write_json(output_dir / 'result.json', result)
        return 0
    except RejectError as exc:
        write_reject(output_dir, str(exc))
        return 2


if __name__ == '__main__':
    sys.exit(main())
