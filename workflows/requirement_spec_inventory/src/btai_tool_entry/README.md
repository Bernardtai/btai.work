# requirement_spec_inventory

依 approach-direction 契約處理 `input.json`，交付 `requirement_spec_inventory.json`；非法輸入寫入 `reject.json`。

## Run

```bash
python inventory.py --input sample/default/input.json --output-dir /tmp/out
python inventory.py --sample-build
```

本機 only；不連線、不登入。
