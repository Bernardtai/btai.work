# tsconfig_inventory — planning draft

This folder contains the first-version planning/work draft for workflow `tsconfig_inventory`.

## Scope
- In scope: 依 approach-direction 契約處理 tsconfig.json 並交付 tsconfig_inventory.json。; 交付 tsconfig_inventory.json
- Out of scope: 不連線; 不登入; 不取代 Agent 撰寫或決策。

## Files
- `inventory_tsconfig.py` — reads `tsconfig.json`, resolves local `extends`, expands `include`/`exclude`/`files`, writes `tsconfig_inventory.json`.

## Setup
Requires Python 3.11+. No third-party packages required. No network access.

## Run
```bash
python inventory_tsconfig.py --input tsconfig.json --output tsconfig_inventory.json
```

## Sample build (testing.md oracles)
```bash
python inventory_tsconfig.py --sample-build --repo-root /path/to/AI-BTAI
```

## Language rule
Messages and summary text are selected by data content language and user language hint; JSON keys remain English. This draft does not hard-code a single UI language.

## Notes
This is planning-only draft. Do not advance to building/evaluating.
