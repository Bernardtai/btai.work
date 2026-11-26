# cron_next planning draft

Planning-only first version for workflow_id=cron_next. This folder is under planning/work/cron_next/ and is not a signed executable btai-tool.

## Setup
- Python 3.8 or later.
- No external packages are required.

## Run
- Put input at request.json with fields: cron, count, optional start, optional language.
- Run: python cron_next.py --input request.json --output next_times.json
- The script writes next_times.json and exits non-zero when validation or computation fails.

## Scope
- Computes the next N UTC times for a standard 5-field cron subset.
- Does not install cron or crontab.

## Language policy
- Do not hardcode one UI language. Summaries, field notes, and warnings should follow the user language in request.language and the language of the input data.
