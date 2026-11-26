# bundle_meta_inventory（規劃階段草稿）

## 目的
依 approach-direction 契約處理 `metafile.json`，離線、決定性地產生 `bundle_meta_inventory.json`。
輸出欄位全部由本次輸入計算得出，不寫死樣本資料；不連線、不登入、不取代 Agent 撰寫或決策。

## 環境需求
- Python 3.10 以上。
- 僅使用標準函式庫（json / hashlib / pathlib / argparse），無第三方依賴。

## 執行
```bash
python inventory.py --input metafile.json --output bundle_meta_inventory.json
```

樣本建置（對照 `testing.md`）：
```bash
PYTHONPATH=packages/btai-core/src:planning python3 planning/work/bundle_meta_inventory/inventory.py --sample-build
```

參數：
- `--input`：輸入 `metafile.json` 路徑（必填，除非 `--sample-build`）。
- `--output`：主要交付物 `bundle_meta_inventory.json` 或 `reject.json` 路徑（必填，除非 `--sample-build`）。
- `--sample-build`：以 house building gate 跑 `testing.md` 案例。

拒收（`invalid_input` 等）時會寫入 `reject.json`（`ok: false` 與明確 `error`），程序以 **exit 1** 結束，供應模擬器與 house-testing 負向案例可判為拒收成功。

## 輸出欄位來源
- `bundle_count`：走訪到的 bundle 節點數量。
- `entry_count`：各 bundle `entry_count` 之和。
- `bundles[].entry_count` / `entries`：對 `files`/`entries`/`paths`/`members` 正規化並排序後的清單長度與內容。
- `content_sha256`：`bundles` 陣列 canonical JSON（排序鍵、無多餘空白）的 SHA-256。
- `source.top_level_keys`：輸入頂層鍵排序清單。

## 語言規則
欄位說明、警示與摘要文字依「資料內容的語言」與「使用者語言」決定並輸出，不寫死單一 UI 語言。

## 驗收建議
1. 以同一 `metafile.json` 連續執行兩次，輸出必須位元組相同（決定性）。
2. 手動改動輸入的 `files` 數量，`entry_count` 與 `content_sha256` 必須同步改變。
3. 確認輸出不含任何樣本／示範數字。

## 邊界
不連線、不登入、不取代 Agent 撰寫或決策；本工具不做內容生成與決策，只做契約化轉換。
