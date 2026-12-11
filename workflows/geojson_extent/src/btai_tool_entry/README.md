# geojson_extent

Deterministic offline CLI for one GeoJSON file.

## Setup
No third-party packages required. Python 3.10+.

## Run
python geojson_extent.py --input input.geojson --geometry-type Polygon --output-dir out

## Inputs
- --input: path to one GeoJSON file
- --geometry-type: case-sensitive GeoJSON type (Point, MultiPoint, LineString, MultiLineString, Polygon, MultiPolygon)
- --output-dir: directory for result.json or reject.json

## Outputs
- result.json on success: ok, geometry_type, min_lon, min_lat, max_lon, max_lat, geometry_count
- reject.json on failure: ok=false, error

## Language policy
JSON keys and numeric coordinates are locale-neutral. Human-readable messages use --report-language when supplied, otherwise the dominant language of input text/user context, falling back to English.

## Scope
Reads one GeoJSON file, walks matching geometries, computes min/max lon/lat, writes result.json or reject.json. No network, reprojection, clipping, buffers, area/length, directory scanning, or multi-file aggregation.
