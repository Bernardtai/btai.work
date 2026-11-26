# hook_config_inventory planning draft

Run:

```bash
python hook_config_inventory.py --input .pre-commit-config.yaml --output hook_config_inventory.json
python hook_config_inventory.py --sample-build
```

Setup: Python 3.10+ and PyYAML (`pip install pyyaml`).

Scope: local-only processing of .pre-commit-config.yaml. No network, no login, and no replacement of Agent writing or decisions.

Output provenance: `repo_count` = len(repos); `hook_count` = len(all hooks); each hook field comes from the corresponding YAML key (`id`, `name`, `language`, `entry`, `args`, `always_run`, `stages`, `files`, `exclude`, `additional_dependencies`) under its repo (`repo`, `rev`).
