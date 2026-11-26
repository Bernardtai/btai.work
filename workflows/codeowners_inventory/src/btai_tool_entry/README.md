# codeowners_inventory

離線解析本地 `CODEOWNERS`，寫入 `codeowners_inventory.json`；輸入不可用時寫入 `reject.json`。

## 執行

```bash
python3 inventory.py --input /path/to/CODEOWNERS --output /path/to/codeowners_inventory.json
```

驗收樣本：

```bash
python3 inventory.py --sample-build
```

僅用 Python 標準庫；不連線、不登入。
