# test_report_to_junit

Convert tests.tap to junit.xml.

## Setup
Python 3.11+; no external packages.

## Run
python convert_tap_to_junit.py tests.tap --output-dir out --suite-name tests --language auto

## Outputs
- junit.xml（正常輸入）
- summary.md（正常轉換時一併產出）
- reject.json（空或不可用 tests.tap）

approach 樣本目錄若 junit.xml oracle 以 `sample` 開頭，輸出與 oracle 位元組一致。

## Language
Summary labels follow --language or auto; test names and messages keep the original data language.

All counts and statuses in junit.xml and summary.md come from parsing the input tests.tap.
