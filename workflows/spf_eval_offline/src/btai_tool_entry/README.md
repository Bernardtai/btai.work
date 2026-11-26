# spf_eval_offline 工作流

依 approach-direction 契約讀取 `spf_snapshot.json`，寫出 `spf_result.json` 或 `reject.json`。

## 使用

```bash
python main.py --input path/to/spf_snapshot.json --output path/to/spf_result.json
```

樣本建置（對照 `testing.md` 與 sample oracle）：

```bash
python main.py --sample-build
```

## 輸出

- 有效輸入：`spf_result.json`（`schema: spf_eval_offline/1`）。
- 無效輸入：`reject.json`（`ok: false` 與明確 `error`）；程序仍以結束碼 0 結束。