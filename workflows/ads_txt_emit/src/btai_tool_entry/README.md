# ads_txt_emit

## 範圍
- In scope: 依 approach-direction 契約處理 ads.json 並交付 ads.txt。交付 ads.txt。
- Out of scope: 不連線、不登入、不取代 Agent 撰寫或決策。

## Setup
Python 3.10+。無外部依賴。

## Run
```bash
python3 ads_txt_emit.py --input ads.json --output ads.txt
python3 ads_txt_emit.py --sample-build --repo-root /path/to/AI-BTAI
```

非法 `schema` 時寫入 `reject.json`（`ok: false` 與明確 `error`）。

## Input
ads.json: JSON。支援 records/ads/entries/items/data 陣列；每筆至少 domain 與 publisher_id。可選 approach_direction_contract.field_map 覆寫映射。

## Output
ads.txt: 每行 domain, publisher_id, relationship, certification_authority_id。

## Language
使用者語言優先（--lang），其次 ads.json language/locale/lang，其次內容 CJK 偵測，最後 en。摘要與警示依此規則。

## Notes
本機固定變換；不連線、不登入。
