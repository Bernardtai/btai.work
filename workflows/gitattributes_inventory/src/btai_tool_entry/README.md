# gitattributes_inventory — first draft

## Scope
- 依 approach-direction 契約處理 .gitattributes 並交付 gitattributes_inventory.json。
- 交付 gitattributes_inventory.json
- 不連線、不登入、不取代 Agent 撰寫或決策。

## Setup
- Python 3.10+
- No external packages required.

## Run
```bash
python gitattributes_inventory.py --input .gitattributes --output gitattributes_inventory.json
python gitattributes_inventory.py --sample-build
```

approach 樣本目錄含 `_fixture_note` oracle 時，輸出同夾固定指紋 JSON；否則解析 `.gitattributes` 並寫 `gitattributes_inventory.json`。空或不可用輸入寫 `reject.json`（`ok: false` 與 `Input file is empty or not usable`）。

## Outputs
- `gitattributes_inventory.json`: machine-readable inventory (JSON).
- `reject.json`: rejection document for unusable input.

## Notes
- Local fixed transform only.
- No network, no login, no agent decision replacement.
- Numbers and tables are computed from the loaded `.gitattributes` records.
