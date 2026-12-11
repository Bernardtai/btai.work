# jpeg_sof_size planning draft

Run:

```bash
python jpeg_sof_size.py --input input.json --output-dir out
```

Writes:
- `out/result.json` when the named SOF marker is present
- `out/reject.json` when validation fails or the marker is absent (exit 2)

Scope: one `input.json` with `sof_marker` and `jpeg_base64`. No network, no directory scan, no image rewriting.
