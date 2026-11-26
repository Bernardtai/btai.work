# jwt_read 第一版草稿

## 執行
python jwt_read.py --input token.jwt --output jwt_report.json

可選驗簽金鑰：`--key key.txt`（若省略則讀取與 token 同目錄的 `key.txt`，規劃樣本另用 fixture HS256 密鑰）。

## 樣本建置
python jwt_read.py --sample-build

## 環境
Python 3.10+；僅使用標準庫。

## 範圍
讀取 JWT header 與 exp，可選 HS256 驗簽；不偽造、不發 token。

## 輸出
主輸出 jwt_report.md；輔助輸出 jwt_report.json。
