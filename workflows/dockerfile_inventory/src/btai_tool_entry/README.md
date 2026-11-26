# dockerfile_inventory

依 approach-direction 契約處理本機 `Dockerfile`，交付 `dockerfile_inventory.json` 或 `reject.json`。離線、不連線、不登入。

## 執行

```bash
python planning/work/dockerfile_inventory/dockerfile_inventory.py \
  --input path/to/Dockerfile \
  --output out/dockerfile_inventory.json
```

非法或不可用的輸入（空白檔等）會寫入 `reject.json`（`ok: false` 與明確 `error`）；可將 `--output` 指到該路徑。

## 樣本建置

對照 `planning/ideas/workflows/dockerfile_inventory/testing.md`：

```bash
python planning/work/dockerfile_inventory/dockerfile_inventory.py --sample-build
```

## 產物

- **成功**：`dockerfile_inventory.json`（`schema`、`stages`、`instructions`、`summary` 等皆由本次解析計算）。
- **拒絕**：`reject.json`。

JSON 內的 `input_bytes`、`input_sha256` 與清單計數皆來自輸入位元組與 Dockerfile 解析，不得寫死樣本數字。