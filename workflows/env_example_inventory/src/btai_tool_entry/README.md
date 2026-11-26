# env_example_inventory

盤點 `.env.example`（或 `.env.sample`、`env.template`）鍵名，輸出 `env_example_inventory.json`（契約見 `planning/ideas/approach-direction.md`）。無法使用的輸入寫入 `reject.json`。

## Run

```bash
python3 env_example_inventory.py --input path/to/.env.example --output-dir out
python3 env_example_inventory.py --sample-build
```

- Python 3.11+，僅標準函式庫。
- 不讀 `.env` 機密檔、不連雲端。