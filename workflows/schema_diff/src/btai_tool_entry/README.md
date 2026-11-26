# schema_diff（規劃草稿）

比對兩份 JSON Schema / OpenAPI 文件的 breaking 變更，交付 `breaking_report.json` 與人可讀摘要。

**狀態**：planning 階段第一版草稿，尚未進入 building / evaluating。

## 安裝

```bash
python -m pip install jsonschema deepdiff
```

兩者皆為 MIT 授權，可商用；未安裝時程式仍可執行，只是略過驗證與外部 diff 輔助。

## 執行

```bash
# 構想樣本（house building gate）
python schema_diff.py --sample-build

# JSON Schema 或 OpenAPI：before 為 --input，同目錄 after.json 自動配對
python schema_diff.py --input sample/openapi_title/before.json --output-dir /tmp/out
```

參數：

| 參數 | 必填 | 說明 |
| --- | --- | --- |
| `--input` / `--old` | 是 | 基準文件（如 `before.json`） |
| `--new` / `--compare` | 否 | 待比文件；省略時用同目錄 `after.json` |
| `--output-dir` | 是 | 輸出目錄（寫入 `breaking_report.json`） |
| `--kind` | 否 | `schema` 或 `openapi`；省略時依文件自動判定 |

## 判定規則（依 plan.md）

- 移除 required 欄位 → `breaking`
- 型別窄化（舊允許型別有新版本不再允許）→ `breaking`
- 移除節點／欄位 → `breaking`
- enum 允許值減少 → `breaking`
- 新增 required 欄位 → `warning`
- 型別放寬、新增欄位 → `info`

## 語言規則

報告、欄位說明與警示文字依「使用者語言」與「資料內容語言」決定。優先序：

1. `--lang` 明確指定。
2. 掃描兩份文件的 `title` / `description` / `summary` 字串，CJK 字元比例達門檻則用 `zh-Hant`。
3. 其餘情況使用 `en`。

語言以字典桶（bucket）查表實作，新增語言只需增加一個桶，程式流程不寫死 locale 列舉。

## 輸出

- `breaking_report.json`：`schema` 為 `schema_diff/1`，含 `breaking` 與 `non_breaking` 陣列（見 `breaking_report.schema.json`）。

## 不在範圍

不產生伺服器、不產生可執行程式骨架或範例 payload。

## 圖表

本工作流不需要圖表，因此不引入 Apache ECharts，也不使用任何外部圖表 CDN。
