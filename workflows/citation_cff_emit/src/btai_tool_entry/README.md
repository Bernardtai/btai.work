# citation_cff_emit

本工作流依 approach-direction 契約，將 `citation.json` 轉換為 `citation.cff.txt`。

## 範圍

- In scope：依 approach-direction 契約處理 citation.json 並交付 citation.cff.txt。
- In scope：交付 citation.cff.txt。
- Out of scope：不連線。
- Out of scope：不登入。
- Out of scope：不取代 Agent 撰寫或決策。

## 安裝

```bash
python -m venv .venv
. .venv/bin/activate
pip install PyYAML jsonschema
```

## 執行

```bash
python emit_citation_cff.py --input citation.json --output citation.cff.txt --lang zh
```

僅驗證：

```bash
python emit_citation_cff.py --input citation.json --validate-only
```

## 輸出

- `citation.cff.txt`：CFF 1.2.0 YAML 文字。
- 終端機訊息：驗證結果與寫出位置。

## 語言規則

- 使用者語言：若提供 `--lang` 或 `citation.json` 的 `language`，優先使用。
- 資料內容語言：未提供時，由 title/abstract/message 等內容推斷（例如 CJK 或 Latin）。
- 原始資料欄位值保留原語言，不進行翻譯。

## 欄位來源

| 輸出欄位 | 來源 |
| --- | --- |
| cff-version | 常數 1.2.0 |
| message | 輸入 message 或依語言選擇預設句 |
| title | 輸入 title |
| authors | 輸入 authors，經欄位正規化 |
| version | 輸入 version |
| doi/date-released/url/repository-code/license/abstract/keywords | 輸入存在時複製 |

## 注意

本階段為規劃草稿，尚未進入 building 或 evaluating。
