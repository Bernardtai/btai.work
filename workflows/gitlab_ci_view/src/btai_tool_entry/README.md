# gitlab_ci_view (planning draft)

Reads exactly one GitLab CI YAML file and emits a `result.json` view selected by `--view`.

## Scope
- Single input file only.
- Views: `stages`, `jobs`, `needs`.
- Output: `result.json`.
- No network, no login, no directory scanning, no content rewriting.

## Setup
```bash
python -m venv .venv
. .venv/bin/activate
pip install PyYAML
```

## Run
```bash
python gitlab_ci_view.py --input .gitlab-ci.yml --view stages --output result.json
python gitlab_ci_view.py --input .gitlab-ci.yml --view jobs --output-dir out
python gitlab_ci_view.py --input .gitlab-ci.yml --view needs --output result.json
```

## Output shape
```json
{
  "view": "stages",
  "source": ".gitlab-ci.yml",
  "data": ["build", "test", "deploy"]
}
```

## Language
Labels, field descriptions, and warnings should follow the user language and the language of the input data. Do not hardcode a single UI language.

## Notes
This is planning-only first-version code. It does not deploy packages or themes.
