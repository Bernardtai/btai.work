# sarif_normalize 工作流草稿

本目錄為 planning 階段第一版草稿，僅處理 results.sarif，產出 report.md（主交付）與輔助 sarif_normalize.json。

## 執行環境
- Python 3.11+（僅標準庫）
- 不需網路、不需登入

## 執行方式
```bash
python planning/work/sarif_normalize/sarif_normalize.py --input results.sarif --output-dir planning/work/sarif_normalize/out
```

可選參數：
- `--include-passed`：納入 kind=pass 的 result
- `--report-language auto`：語言規則為跟隨資料內容與使用者語言，不寫死單一語言

## 輸出
- `report.md`：人類可讀摘要與明細
- `sarif_normalize.json`：輔助正規化資料，含 findings 與 summary

## 範圍
- 做：依 approach-direction 契約處理 results.sarif 並交付 sarif_normalize.json；交付 sarif_normalize.json。
- 不做：不連線、不登入、不取代 Agent 撰寫或決策。
