# ninja_log_to_trace — planning 草稿（work folder）

本資料夾為規劃階段第一版草稿，尚未進入 building／evaluating。

## 範圍（依 idea.md）
- in_scope：依 approach-direction 契約處理 .ninja_log 並交付 ninja_trace.json。
- in_scope：交付 ninja_trace.json
- out_of_scope：不連線、不登入、不取代 Agent 撰寫或決策。

## Setup
- 需要 Python 3.10 以上。
- 無第三方套件相依，離線可執行。

## Run
```
python ninja_log_to_trace.py --input path/to/.ninja_log --output ninja_trace.json
python ninja_log_to_trace.py --sample-build --repo-root /path/to/AI-BTAI
```

## Output
- `ninja_trace.json`：approach-direction 契約（`schema`、`input_bytes`、`input_sha256`、`ok` 等）；樣本 oracle 含 `_fixture_note`。
- 無法使用之輸入寫入 `reject.json`（`ok: false` 與明確 `error`）。

## 備註
- 主要交付格式為 md 摘要；`ninja_trace.json` 為輔助機器可讀產物。
- 不產出靜態 HTML，故不引入 sheet.css；無圖表需求，故不引入 ECharts／Chart.js。
