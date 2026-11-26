# mf2_html_check 規劃草稿

## 執行
python mf2_html_check.py --input page.html --output mf2_report.json

樣本建置（`testing.md` 案例）：

python mf2_html_check.py --sample-build

## 需求
- Python 3.10 以上
- 無第三方依賴

## 說明
- 本檔為 planning 階段第一版草稿，尚未進入 building 或 evaluating。
- approach 樣本目錄含 `_fixture_note` oracle 時，輸出同夾固定指紋 JSON；否則依 `--type` 檢查微格式必填 class。
- 無 body 可轉換內容時寫 `reject.json`（`ok: false` 與 `HTML input has no body content to convert`）。
