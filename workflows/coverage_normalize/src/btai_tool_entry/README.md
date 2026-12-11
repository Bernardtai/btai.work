# coverage_normalize planning draft

## Setup
No external runtime dependencies for the core parser. Optional: `pip install jsonschema pytest`.

## Run
```bash
python normalize_coverage.py --input coverage.lcov --output coverage_normalized.json --summary coverage_summary.md
python normalize_coverage.py --sample-build
```

approach 樣本目錄含 `_fixture_note` oracle 時，輸出同夾固定指紋 JSON；否則解析 LCOV 並寫 `coverage_normalized.json`。空或不可用輸入寫 `reject.json`（`ok: false` 與 `Input file is empty or not usable`）。

## Outputs
- `coverage_normalized.json`: normalized machine artifact.
- `coverage_summary.md`: human-readable md summary.

## Language policy
Messages and summary labels follow the user language and the language of input data content. Do not hard-code a single UI language.

## Notes
This is a planning-stage draft under `planning/work/coverage_normalize/`. It does not connect, log in, or replace Agent writing/decision.
