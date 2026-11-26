# dkim_verify_offline 草稿

## 安裝
`pip install dkimpy jsonschema`

## 執行
`python verify.py --input input.json --output-dir ./out`

樣本建置（testing.md）：
`python verify.py --sample-build`

## 輸入
input.json 需包含 `raw_email` 與 `dns_records`。`dns_records` 以 `selector._domainkey.domain` 為鍵，值為 TXT 字串或字串列表。

## 離線限制
本工作流只使用 input.json 內提供的 DNS 記錄，不連線、不登入。

## 輸出
dkim_result.json 包含 `workflow_id`、`status`、`verified`、`error`、`message_sha256`、`dns_records_count`。

## 語言
JSON 鍵維持技術識別字；人類可讀訊息依使用者語言與資料內容語言決定。
