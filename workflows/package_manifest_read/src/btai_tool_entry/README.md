# package_manifest_read

依 approach-direction 契約處理 `input.json`，交付 `package_manifest.json`；非法輸入寫入 `reject.json`。

## 執行

```bash
python build_manifest.py --input input.json --output package_manifest.json
```

## 樣本建置（testing.md）

```bash
python build_manifest.py --sample-build
```

## 邊界

- 不連線、不登入。
- 不取代 Agent 撰寫或決策；僅依契約做固定變換。