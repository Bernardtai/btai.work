# security_txt_check（planning draft）

檢查既有 `security.txt` 必填欄位（RFC 9116 / approach-direction 契約），輸出 `security_report.json`。無法使用的輸入寫入 `reject.json`。

## 執行

```bash
python3 security_txt_check.py --input ./security.txt --output-dir ./out
```

樣本建置（`testing.md` 案例）：

```bash
python3 security_txt_check.py --sample-build
```

## 範圍

- 檢查 Contact（`mailto:` 或 `https:`）與 Expires（須含時區）。
- 不改寫輸入、不驗證 URI 是否存在、不檢查 PGP 簽章。