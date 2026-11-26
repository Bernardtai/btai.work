# saml_role_view (planning draft)

Reads one SAML metadata file and emits a role-specific view for `role=idp`, `role=sp`, or `role=certs`.

## Scope
- Single input file only.
- Outputs endpoints or certificate subjects; never private keys.
- No network, no batch scanning, no login/publish.

## Setup
```bash
python -m venv .venv
. .venv/bin/activate
pip install lxml cryptography orjson
```

## Run
```bash
python saml_role_view.py --input metadata.xml --role idp --output-dir out
python saml_role_view.py --input metadata.txt --role sp --output out/result.json
python saml_role_view.py --input metadata.xml --role certs --output-dir out --language zh-Hant
```

## Outputs
- `result.json`: auxiliary contract with entity_id, role-specific records, source hash, and provenance.
- `result.md`: human-readable markdown summary.

## Language
The markdown summary follows the user language when provided; otherwise it follows the input data content language via a CJK/text heuristic. JSON field names stay stable.
