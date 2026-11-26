# tf_file_inventory

離線盤點單一 `main.tf` 或 `main.tf.json` 中的 Terraform 區塊（`resource`、`data`、`module`、`variable`），寫出 `tf_file_inventory.json`；非法輸入寫 `reject.json`。

## Run

```bash
python tf_file_inventory.py --input main.tf --output tf_file_inventory.json
python tf_file_inventory.py --sample-build --repo-root /path/to/AI-BTAI
```

## Output

`tf_file_inventory.json` 含 `blocks[{kind, type, name, address, body_sha256}]` 與 `modules[{name, source}]`；重複 `address` 時拒絕。
