# form_payload_check 工作流

依 approach-direction 契約讀取 `forms.json`，寫出 `form_errors.json` 或 `reject.json`。

## 使用

```bash
python form_payload_check.py --input path/to/forms.json --output path/to/form_errors.json
```

樣本建置（對照 `testing.md` 與 sample oracle）：

```bash
python form_payload_check.py --sample-build
```

## 輸出

- 有效輸入：`form_errors.json`（`schema: form_payload_check/1`）。
- 無效輸入：`reject.json`（`ok: false` 與明確 `error`）；程序仍以結束碼 0 結束。

## 限制

- 不連線、不登入、不取代 Agent 撰寫或決策。
- 僅處理本機輸入檔案。