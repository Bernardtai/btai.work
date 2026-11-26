# sitemap_xml 草案（planning/work/sitemap_xml/）

## 設定
- Python 3.10+；無外部依賴。

## 執行
```bash
python3 sitemap_xml.py --input urls.json --output sitemap.xml
```

## 輸入
urls.json 為 JSON 陣列；每項可為 URL 字串，或含 loc（必填）、lastmod（可選）、priority（可選）的物件。不爬站、不推斷 lastmod。

## 輸出
sitemap.xml，包含 urlset 與每個 loc；lastmod/priority 僅在輸入明確提供時輸出。

## 語言規則
UI/說明文字依使用者語言；資料值依輸入資料原樣。XML 不含在地化文案。
