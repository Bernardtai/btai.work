# csp_report 第一版草稿

規劃階段草稿，僅供後續 building/evaluating 使用；本輪不部署、不進公開產線。

## 需求
- Python 3.10+
- 無外部依賴（標準庫）

## 執行
```bash
python csp_report.py --input policy.txt --output directives.json
```

- `--input`：必要，CSP 政策文字檔（`policy.txt`）。
- `--output`：必要，成功時寫入 `directives.json`；非法或空輸入且目標為 `reject.json` 時寫入拒絕物件（`ok: false` 與 `error`）。

## 範圍
- 以分號切割 CSP 字串，列出 directive 名稱與值 token。
- 交付 `directives.json`（`schema`: `csp_report/1`）。
- 不建議或評分政策內容。

## 樣本建置
```bash
python csp_report.py --sample-build --repo-root /path/to/AI-BTAI
```