# complexity_report draft

Run:

python analyze_complexity.py --input path/to/file.py --output-dir ./out

Sample build (matches `documents/complexity_report/testing.md`):

python analyze_complexity.py --sample-build --repo-root /data

Setup:

- Python 3.8+ (3.10+ for match support in metrics).
- No network or external packages.

Outputs:

- complexity_report.json: structured functions array, totals, top_function.
- report.md: optional Markdown summary table derived from the same computed values.

No HTML, charts, execution, or external APIs are used.
