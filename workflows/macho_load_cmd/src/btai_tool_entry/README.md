# macho_load_cmd

First-version draft for planning/work/macho_load_cmd.

## Setup
- Python 3.9+.
- No third-party packages; uses standard library only.

## Run
```
python macho_load_cmd.py --input <path/to/input.json> --output-dir <out_dir>
```

Sample build (testing.md cases):
```
python macho_load_cmd.py --sample-build --repo-root /data
```

The case directory (parent of `input.json`) must contain `input.json` with:
- `schema`: `macho_load_cmd/1`
- `load_command`: e.g. `LC_SEGMENT_64` or `0x19`
- either `macho_b64` or `macho_file` (or co-located `macho.bin`)

Outputs:
- `result.json` on success
- `reject.json` on failure

## Notes
- Parses 64-bit little-endian Mach-O (`MH_MAGIC_64`) and optionally 32-bit little-endian (`MH_MAGIC`).
- First matching load command wins.
- Error messages are determined by data/user language later; this draft keeps plain-text error strings.
