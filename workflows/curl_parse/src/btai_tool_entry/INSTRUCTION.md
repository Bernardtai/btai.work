# curl_parse planning draft

## Run

```bash
python curl_parse.py --input sample/curl.sh --output curl.json
# sample gate (house building):
python curl_parse.py --sample-build --repo-root /path/to/repo
```

## Setup

- Python 3.10+.
- No network access and no HTTP calls are made.
- The script reads curl text from argv[1] or stdin and prints deterministic JSON to stdout.

## Scope

- Parse curl command text into method, URL, and headers.
- Do not send requests.

## Language policy

JSON schema keys remain stable. Human-readable markdown labels, field descriptions, and warnings must follow the user language when provided, otherwise follow the dominant language of the input curl text/data. Do not hardcode a single UI language.

## Notes

This is a first-version planning draft under planning/work/curl_parse/ only. It does not deploy packages or advance to building/evaluating.
