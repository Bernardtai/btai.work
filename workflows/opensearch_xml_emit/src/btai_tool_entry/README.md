# opensearch_xml_emit 第一版草稿

## 執行
python3 emit_opensearch_xml.py --input opensearch.json --output opensearch.xml --report opensearch_report.md

## 設定
Python 3.9+，僅使用標準庫。無網路、無登入。

## 輸入契約
opensearch.json 支援 snake_case 與 camelCase。必要欄位：short_name/ShortName、description/Description、url_template/url.template。可選：input_encoding、url_type、url_method、image、developer、contact、attribution、syndication_right、adult_content、language、parameters、urls。

## 輸出
opensearch.xml（OpenSearch Description 1.1 namespace）與可選 Markdown 驗證摘要。

## 語言規則
不寫死單一 UI 語言；--lang 或 user_language 決定訊息語言，XML 值取自輸入資料。

## 限制
不連線、不登入、不取代 Agent 撰寫或決策。未知欄位預設警告，--strict 時失敗。
