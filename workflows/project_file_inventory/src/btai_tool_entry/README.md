# project_file_inventory planning draft

Approach-direction 草稿：讀取 `input.json`，寫出 `project_file_inventory.json` 或 `reject.json`。

## 執行

```bash
python3 project_file_inventory.py --input path/to/input.json --output path/to/project_file_inventory.json
```

## Sample build（對齊 testing.md）

```bash
python3 project_file_inventory.py --sample-build
```

需要 Python 3.8+ 與標準函式庫；`--sample-build` 會從 repo 根目錄載入 `packages/btai-core`。