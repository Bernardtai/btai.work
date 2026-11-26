# kubeconfig_safe_view

Planning draft for the kubeconfig safe view workflow. This is planning/work only; do not ship or evaluate from this folder.

## Scope
- Read one kubeconfig YAML file.
- `--view` must be `contexts`, `clusters`, or `user_names`.
- Write `result.json` with only safe names; never write certificates, tokens, passwords, or other credentials.
- Do not scan directories, do not batch multiple files, do not log in, and do not publish.

## Setup
- Python 3.10+
- Install PyYAML:
  - `python -m pip install PyYAML`

## Run
- `python kubeconfig_safe_view.py --input ./input.yaml --view contexts --output ./result.json`
- Or: `python kubeconfig_safe_view.py --input ./input.yaml --view user_names --output-dir ./out`

## Output
`result.json` contains `view` and `items`; `items` is the computed safe name list for the chosen view.

## Language
User-facing messages and labels should follow the user language and the language of the input data content; do not hard-code a single UI language.
