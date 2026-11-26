# vcard_export 第一版草稿

## 安裝與執行
本草稿僅使用 Python 3 標準庫。

```bash
python generate_vcard.py --input contacts.json --outdir out
```

## 輸出
- out/contacts.vcf
- out/report.html

## 備註
- 不查詢真人、不查電話簿。
- 報告語言依 contacts.json 的 lang 或使用者參數決定。
- HTML 使用 https://btai.work/sheet.css 與 main.sheet。
