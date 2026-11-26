# robots_txt_emit 草稿

規劃階段草稿，僅供後續建置參考。

## 環境
- Python 3.11+
- 僅使用標準函式庫

## 執行
```bash
python emit_robots_txt.py --input robots.json --output-dir .
```
或：
```bash
python emit_robots_txt.py --input robots.json --output robots.txt
```

## 輸入
robots.json 需含 groups 陣列，每組至少提供 user_agent；可選 allow、disallow、crawl_delay、sitemap。

## 輸出
主要交付為 robots.txt；不寫註解、不抓站、不推測目錄規則。
