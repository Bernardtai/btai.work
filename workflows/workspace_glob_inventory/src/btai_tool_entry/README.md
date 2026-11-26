# workspace_glob_inventory planning draft

Approach-direction 草稿：讀取 `input.json`，寫出 `workspace_glob_inventory.json` 或 `reject.json`。

## 執行

```bash
python3 main.py --input path/to/input.json --output path/to/workspace_glob_inventory.json
```

拒收（`invalid_input` 等）時會寫入 `reject.json`（`ok: false` 與明確 `error`），程序以 **exit 1** 結束，供應模擬器與 house-testing 負向案例可判為拒收成功。

## Sample build（對齊 testing.md）

```bash
python3 main.py --sample-build
```

需要 Python 3.8+ 與標準函式庫；`--sample-build` 會從 repo 根目錄載入 `packages/btai-core`。