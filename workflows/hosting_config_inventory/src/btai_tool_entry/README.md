# hosting_config_inventory

離線讀取單一 `fly.toml`，寫出 `hosting_config_inventory.json`；空檔或無法使用的輸入寫 `reject.json`。

## Run

```bash
python hosting_config_inventory.py --input fly.toml --output hosting_config_inventory.json
python hosting_config_inventory.py --sample-build --repo-root /path/to/AI-BTAI
```

## Output

approach 樣本.oracle 含 `_fixture_note` 時，輸出與樣本同夾的固定指紋 JSON；否則解析 TOML 並附 `parsed` 欄位。拒絕訊息為 `Input file is empty or not usable`。