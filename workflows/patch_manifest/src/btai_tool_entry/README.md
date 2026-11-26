# patch_manifest 第一版草稿

## 用途
本工作流在本機解析 `changes.patch`，依 approach-direction 契約整理變更資訊，並輸出 `patch_manifest.json`。不連線、不登入、不取代 Agent 撰寫或決策。

## 執行方式
```bash
python3 patch_manifest.py --input changes.patch --output patch_manifest.json
```

驗收樣本（對照 `testing.md`）：
```bash
python3 patch_manifest.py --sample-build
```

可選參數：
```bash
python3 patch_manifest.py \
  --input changes.patch \
  --output patch_manifest.json \
  --contract approach_direction.json \
  --language-hint zh-Hant
```

## 輸入
- 必填：`changes.patch`（unified diff 文字檔）。
- 選填：approach-direction 契約 JSON（`--contract`）。
- 選填：語言提示（`--language-hint`）。

## 輸出
- 主要輸出：`patch_manifest.json`。
- 選填：`manifest_summary.md`（使用 `--markdown-summary`）。

## 欄位來源
- `files[].path`、`files[].change_type`：由 `diff --git`、`+++`、`---`、`new file mode`、`deleted file mode`、`rename from` 等標頭解析。
- `files[].hunks`：統計 `@@ ` 開頭的 hunk 行數。
- `files[].added_lines`：統計 `+` 開頭且非 `+++` 的行數。
- `files[].removed_lines`：統計 `-` 開頭且非 `---` 的行數。
- `source.sha256`、`files[].sha256`：對輸入 patch 與各 diff 區段計算 SHA-256。
- `summary`：由上述檔案記錄彙總。

## 語言規則
不寫死單一 UI 語言。依 `--language-hint` 與 patch 內容中的 CJK 比例決定人類可讀訊息與摘要語言；機器鍵名保持穩定。

## 契約處理
若提供 approach-direction 契約 JSON，會記錄契約路徑、SHA-256 與欄位清單，並依契約中 `allowed_fields`（若存在）檢查 manifest 欄位；未提供時使用內建預設欄位。

## 注意
- 僅處理本機檔案，不進行網路請求。
- 不登入任何服務。
- 不替代 Agent 撰寫或決策，只產生可追溯的 manifest。
