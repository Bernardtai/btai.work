# asyncapi_inventory planning draft

Run:

```bash
python asyncapi_inventory.py --input asyncapi.yaml --output asyncapi_inventory.json
python asyncapi_inventory.py --sample-build
```

Setup: Python 3.10+ and PyYAML (`pip install pyyaml`).

Scope: local-only processing of asyncapi.yaml. No network, no login, and no replacement of Agent writing or decisions.

Output provenance: counts and lists are derived from parsed YAML — `server_count` / `servers` from `servers`; `channel_count` / `channels` from `channels`; `operation_count` / `operations` from each channel `publish` / `subscribe`; `schema_count` / `schemas` and `message_count` / `messages` from `components`. `info_title` and `info_version` come from `info`. Empty or non-AsyncAPI input writes `reject.json` with `ok: false`.