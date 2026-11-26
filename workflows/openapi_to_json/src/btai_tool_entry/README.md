# openapi_to_json planning draft

Run:

```bash
python openapi_to_json.py --input openapi.yaml --output openapi.json
python openapi_to_json.py --sample-build
```

Setup: Python 3.10+ and PyYAML (`pip install pyyaml`).

Scope: local-only conversion of `openapi.yaml` (or JSON OpenAPI) to `openapi.json`. Mapping keys are sorted by codepoint; array element order is preserved. External `$ref` strings are not resolved. No network, no login, and no replacement of Agent writing or decisions.

Input contract: root mapping must include `openapi` and `paths`. Empty or unusable input writes `reject.json` with `ok: false`.