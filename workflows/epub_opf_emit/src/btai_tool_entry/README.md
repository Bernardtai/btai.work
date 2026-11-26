# epub_opf_emit（規劃草稿 v1）

依 approach-direction 契約將 `opf.json` 轉為 `content.opf.xml`。本目錄僅為 planning 階段的初版草稿，尚未交付可簽章執行的 btai-tool，不進入 building／evaluating。

## 檔案
- `epub_opf_emit.py`：主程式（input opf.json → output content.opf.xml）。
- `schemas/opf_input.schema.json`：opf.json 輸入規格（檢核用）。
- `README.md`：本說明。

## 安裝
```
python3 -m venv .venv
. .venv/bin/activate
pip install lxml jsonschema
```

## 執行
```
python3 epub_opf_emit.py --input opf.json --outdir build/
python3 epub_opf_emit.py --input opf.json --outdir build/ --lang zh-Hant --report build/report.md
```

## 行為
- 語言規則：未指定 `--lang` 時採用 `opf.json` 的 `metadata.language`，仍無值時 fallback `en`；訊息字串依該語言輸出，不寫死單一 UI 語言。
- 資料來源：`content.opf.xml` 每個欄位皆由本次輸入計算，對照表見 `--report` 產出的 provenance 清單（即 testing oracle 依據）。
- 範圍外：不連線、不登入、不取代 Agent 撰寫或決策。
