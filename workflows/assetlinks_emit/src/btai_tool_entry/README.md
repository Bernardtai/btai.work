# assetlinks_emit — planning draft

本目錄為 `assetlinks_emit` 家用工作流的第一版規劃草稿，僅做**本機固定變換**：讀取 `statements.json` 並產出 `assetlinks.json`。

## 範圍
- in_scope：依 approach-direction 契約處理 `statements.json` 並交付 `assetlinks.json`；交付 `assetlinks.json`。
- out_of_scope：不連線、不登入、不取代 Agent 撰寫或決策。

## 執行
```bash
python3 assetlinks_emit.py \
  --input statements.json \
  --output assetlinks.json
```

### 參數
- `--input`：`statements.json` 路徑（必填）。
- `--output`：`assetlinks.json` 或 `reject.json` 路徑（必填）。
- `--sample-build`：跑 `testing.md` 內樣本案例並寫入 `eval.json`。

## 輸出
- `assetlinks.json`：通過驗證時的交付檔；非法輸入則寫入 `reject.json`（`ok: false` 與 `error`）。

## 語言規則
- 報告文字依「使用者語言」優先；若未提供，依「資料內容語言」推斷（例如資料含 CJK 則用 `zh-Hant`，否則 `en`）。
- 不寫死單一 UI 語言。

## 契約說明
- relation 正規化使用內建 `ALIASES` 靜態別名表；後續可改由 `alias_table_path` 或 approach-direction 契約擴充。
- target 欄位：`namespace` 預設 `android_app`；`package_name` 必填；`sha256_cert_fingerprints` 轉大寫去空白。
- assetlinks.json 為純 JSON 陣列，不含網路請求或登入行為。

## 檔案
- `assetlinks_emit.py`：主程式。
- `schemas/statements.schema.json`：輸入 schema 規格（輔助驗證用）。
