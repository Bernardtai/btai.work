# dependency_update_config planning draft

Run:

```bash
python dependency_update_config.py --input dependabot.yml --output dependency_update_config.json
python dependency_update_config.py --sample-build
```

Setup: Python 3.10+ and PyYAML (`pip install pyyaml`).

Scope: local-only processing of dependabot.yml. No network, no login, and no replacement of Agent writing or decisions.

Output provenance: `update_count` = len(normalized updates); each update field comes from the corresponding YAML key (`package-ecosystem`, `directory`, `schedule`, `labels`, `open-pull-requests-limit`, and related optional nodes); `version` and optional `registries` / `enable-beta-ecosystems` mirror the source file.