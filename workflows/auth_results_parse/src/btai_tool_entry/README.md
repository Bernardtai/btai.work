# auth_results_parse

First-version planning draft under `planning/work/auth_results_parse/`.

## Setup
- Python 3.11+.
- No third-party packages required.

## Run
```bash
python auth_results_parse.py --input message.eml --output-dir ./out
```

樣本建置（對照 `planning/ideas/workflows/auth_results_parse/testing.md`）：
```bash
python auth_results_parse.py --sample-build --repo-root /path/to/AI-BTAI
```

## Scope
- Reads local `message.eml`.
- Applies approach-direction contract locally.
- Writes `auth_results.json`.
- Does not connect, log in, or replace agent writing/decision.

## Notes
- This is planning/work draft only; not building or evaluating.
- Language: generated labels follow user language, otherwise input data language.
