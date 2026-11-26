# compose_inventory

依 approach-direction 契約處理本機 `compose.yaml`，交付 `compose_inventory.json` 或 `reject.json`。離線、不連線、不登入。

## 執行

```bash
python planning/work/compose_inventory/compose_inventory.py \
  --input path/to/compose.yaml \
  --output out/compose_inventory.json
```

非法或不可用的輸入（空白檔等）會寫入 `reject.json`（`ok: false` 與明確 `error`）；可將 `--output` 指到該路徑。

## 樣本建置

對照 `planning/ideas/workflows/compose_inventory/testing.md`：

```bash
python planning/work/compose_inventory/compose_inventory.py --sample-build
```

## 產物

- **成功**：`compose_inventory.json`（`version`、`services`、`networks`、`volumes` 等皆由本次解析計算）。
- **拒絕**：`reject.json`。

JSON 內的 `input_bytes`、`input_sha256` 與服務清單皆來自輸入位元組與 YAML 解析，不得寫死樣本數字。