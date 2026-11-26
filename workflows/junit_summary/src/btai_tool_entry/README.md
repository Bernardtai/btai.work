# junit_summary planning draft

Status: planning only. Do not deploy, build, or evaluate.

## Setup
Python 3.10+; no third-party dependencies. Uses only standard library.

## Run
python junit_summary.py --input results.xml --output junit_summary.json --md-out junit_summary.md

## Sample build (testing.md oracles)
python junit_summary.py --sample-build

## Notes
- Reads JUnit XML testsuite attributes and testcase elements.
- Does not rerun tests.
- passed = tests - failures - skipped - errors.
- Human-readable markdown language follows user --language, else inferred from XML content (CJK -> zh, else en).
- junit_summary.json is the canonical machine-readable artifact; markdown is primary human-readable summary.
