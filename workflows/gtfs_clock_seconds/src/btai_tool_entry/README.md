# gtfs_clock_seconds planning draft

Run:
python gtfs_clock_seconds.py --input input.csv --column arrival_time --output result.json --summary summary.md

Optional:
python gtfs_clock_seconds.py --input input.csv --column arrival_time --output-dir out --language zh

Scope: one CSV in, result.json auxiliary out, and summary.md primary Markdown out.
No network. No directory scanning. Do not rewrite input content.

Language: labels follow --language/user language, else data-content CJK heuristic, else English.
