# subscription_periods

Approach-direction building gate: `input.json` → `subscription_periods.json` or `reject.json`.

## Run

```bash
python subscription_periods.py --input input.json --output subscription_periods.json
```

Sample build (all `testing.md` cases):

```bash
python subscription_periods.py --sample-build
```

## Setup

Python 3.11+; `btai-core` on `PYTHONPATH` for `--sample-build` only. No network access.
