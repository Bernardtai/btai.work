# openapi_inventory planning draft

Run:

```bash
python openapi_inventory.py --input openapi.yaml --output openapi_inventory.json
python openapi_inventory.py --sample-build
```

Setup: Python 3.10+ and PyYAML (`pip install pyyaml`).

Scope: local-only processing of openapi.yaml. No network, no login, and no replacement of Agent writing or decisions.

Output provenance: `path_count` = len(paths); `operation_count` = len(HTTP operations); each operation lists `path`, `method`, and optional OpenAPI fields (`operationId`, `summary`, `description`, `tags`). `schema_count` / `schemas` come from `components.schemas`; `security_scheme_count` / `security_schemes` from `components.securitySchemes`. `info_title` and `info_version` come from `info`.