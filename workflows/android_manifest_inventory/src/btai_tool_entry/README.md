# android_manifest_inventory — 規劃階段草稿

狀態：building 閘道樣本已通過（`--sample-build`）；尚非可簽章執行的 btai-tool。

## 用途
讀取本機 AndroidManifest.xml，輸出 `android_manifest_inventory.json`（清單、計數、來源雜湊）與同名 Markdown 摘要。全程離線：不連線、不登入、不取代 Agent 撰寫或決策。

## 安裝
```
pip install defusedxml jsonschema
```

## 執行
```
python planning/work/android_manifest_inventory/android_manifest_inventory.py \
  --input path/to/AndroidManifest.xml \
  --output out/android_manifest_inventory.json \
  --user-language zh-Hant
```

樣本建置（對照 `planning/ideas/workflows/android_manifest_inventory/testing.md`）：
```
python planning/work/android_manifest_inventory/android_manifest_inventory.py --sample-build
```

未指定 `--user-language` 時，會偵測 manifest 字串值是否含 CJK 字元決定輸出語言，最後回退 `en`。

## 產物
- 成功：`--output` 指定路徑的 `android_manifest_inventory.json`（機器可讀清單）。
- 拒絕：同路徑或 `reject.json`（`ok: false` 與明確 `error`）。

## 資料準確性
報告與 JSON 內的數字皆來自本次解析：`source.sha256` 來自檔案位元組雜湊、`metrics.*` 來自清單長度與集合運算、`metrics.exported_components` 來自 `android:exported="true"` 列舉，不得寫死任何示範數字。

## 範圍
- in_scope：依 approach-direction 契約處理 AndroidManifest.xml 並交付 android_manifest_inventory.json。／交付 android_manifest_inventory.json
- out_of_scope：不連線、不登入、不取代 Agent 撰寫或決策。
