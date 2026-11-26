# exif_ifd_tags 第一版草稿

規劃階段草稿，僅供後續 building 參考。

## 安裝
pip install Pillow piexif jsonschema tabulate

## 執行
python exif_ifd_tags.py --input path/to/input.jpg --ifd exif --output-dir out

參數：
- --input：單一 JPEG
- --ifd：image、exif、gps
- --output：result.json 路徑（可選）
- --output-dir：輸出目錄（可選，預設 .）
- --lang：報告語言偏好（可選）

## 輸出
- out/result.json：契約檔
- out/result.md：markdown 摘要

## 語言規則
報告標題與警示依使用者語言與資料內容語言決定；不寫死單一 UI 語言。
