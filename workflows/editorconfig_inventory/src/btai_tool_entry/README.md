# editorconfig_inventory（planning draft）

盤點 `.editorconfig` 區段與鍵值，輸出 `editorconfig_inventory.json`（契約見 `planning/ideas/approach-direction.md`）。無法使用的輸入寫入 `reject.json`。

## 執行

```bash
python3 editorconfig_inventory.py --input ./.editorconfig --output-dir ./out
```

樣本建置（testing.md 案例）：

```bash
python3 editorconfig_inventory.py --sample-build
```

## 範圍

- 只解析並盤點，不對工作樹套用規則。
- 同一區段重複鍵仍各寫一列，程序退出碼為 2。
- `root` 僅來自檔首（第一個區段之前）的 `root = true|false`。