# reuse_spdx_header_report

Setup: Python 3.11+, no third-party packages. Implementation delegates to `document_organize/specialized.py`.

Run:

```bash
python3 work/reuse_spdx_header_report/reuse_spdx_header_report.py --input data/samples/reuse_spdx_header_report/sample/pass/file_list.json --output-dir out
```

Sample build (oracle comparison):

```bash
python3 work/reuse_spdx_header_report/reuse_spdx_header_report.py --sample-build
```

Outputs:
- `spdx_header_report.json` (primary machine-readable report)
- Sidecar copies from the sample directory (e.g. `doc.md`, `guide.md`, `reference.md`)

Invalid `file_list.json` (non-list `files`) writes `reject.json` and exits 0.
