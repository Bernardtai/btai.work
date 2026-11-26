# team_template_fill draft (planning only)

## 執行

```bash
python team_template_fill.py --input fields.json --output filled.md
```

`fields.json` 須含 `template_id`（pr|adr|issue|release）與該模板必填欄位。缺欄且輸出路徑為 `reject.json` 時寫入 `{"ok":false,"error":...}` 並以 exit 0 結束。

## 建置閘道

```bash
PYTHONPATH=packages/btai-core/src python3 team_template_fill.py --sample-build --repo-root <AI-BTAI 根目錄>
```

## 行為

- 缺必填欄位時 fail closed，不補齊、不發明。
- 無網路、無外部依賴。
