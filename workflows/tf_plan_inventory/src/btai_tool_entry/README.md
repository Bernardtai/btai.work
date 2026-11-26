# tf_plan_inventory

離線解析 Terraform plan JSON（`tfplan.json`），將 `resource_changes` 分桶後寫出 `tf_plan_inventory.json`；非法輸入寫 `reject.json`。

## Run

```bash
python tf_plan_inventory.py --input tfplan.json --output tf_plan_inventory.json
python tf_plan_inventory.py --sample-build --repo-root /path/to/AI-BTAI
```

## Output

`tf_plan_inventory.json` 含 `summary`（`total`、`by_bucket`、`flagged_delete_or_replace`）、`per_module`、`per_provider`、`flagged_addresses` 與逐筆 `resources`（`address`、`bucket`、`actions`、`module`、`provider`、`risk`）。