# systemd_unit_section draft

Single-file planning draft. Reads one systemd unit text file and writes `result.json` for the selected section.

## Requirements

- Python 3.10+
- No external packages and no network access

## Run

```bash
python3 systemd_unit_section.py --input path/to/input.service --section Service --output result.json
python3 systemd_unit_section.py --input path/to/input.service --section Unit --output-dir out
```

## Output JSON shape

```json
{
  "source": "path/to/input.service",
  "section": "Service",
  "found": true,
  "entries": [{"key": "ExecStart", "value": "/usr/bin/foo"}],
  "key_count": 1
}
```

## Notes

- Only one input file; no directory scanning, batch processing, login, or publishing.
- `entries` preserves source order and duplicate keys in the selected section.
- Values are not rewritten; only surrounding whitespace is trimmed.
- JSON field names are stable; any human-readable messages in later UI should follow the user language and the input data language rather than hardcoding one UI language.
