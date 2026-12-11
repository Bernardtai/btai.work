# planning draft — log_http_status_slowest

This is a planning-stage first-version draft. The existing work folder is `data/work/log_http_status_slowest/` with `README.md` and `log_http_status_slowest.py`; merge and enhance those files rather than replacing them blindly.

## Run
```
python log_http_status_slowest.py --input /path/access.log --output-dir /path/out [--top-slow 10] [--lang zh]
```

## Setup
- Python 3.8+.
- No network access, no external packages, no subprocess shell pipelines.
- Reads one local UTF-8 text access log; writes `stats.json`, `result.json`, and `report.md` to the output directory.

## Scope notes
- In scope: single-file offline parsing of common combined access log lines; status histogram and top-N slow request report.
- Out of scope: live log shipping, Elasticsearch/Splunk export, multi-file directory scans, distributed tracing, service mesh metrics, TLS/decryption.

## Language rule
Report labels and warnings follow the user language hint and the log data content language; schema field names and numeric values stay locale-neutral; request snippets echo source text.
