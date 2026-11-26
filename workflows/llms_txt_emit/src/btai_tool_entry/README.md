# llms_txt_emit

## 範圍
- In scope: 依 approach-direction 契約處理 llms.json 並交付 llms.txt。交付 llms.txt。
- Out of scope: 不連線、不登入、不取代 Agent 撰寫或決策。

## Setup
Python 3.10+。無外部依賴。

## Run
```bash
python3 llms_txt_emit.py --input llms.json --output llms.txt
python3 llms_txt_emit.py --sample-build --repo-root /path/to/AI-BTAI
```

非法 `schema` 或必填欄位缺失時寫入 `reject.json`（`ok: false` 與明確 `error`）。

## Input
`llms.json`：`schema` 須為 `llms_txt_emit/1`。必填 `title`、`summary`、`sections`。每個 section 須有 `heading`（或 `name`）與非空 `links`（或 `items`）。每條 link 須有 `title` 與絕對 `https` 的 `url`；選填 `note`（或 `description`）。

## Output
`llms.txt`：`# title`、空行、`> summary`、之後各 section 為 `## heading` 與 markdown 連結清單（`- [title](url)` 或含 `: note`）。

## Notes
本機固定變換；不連線、不登入、不抓取 URL。