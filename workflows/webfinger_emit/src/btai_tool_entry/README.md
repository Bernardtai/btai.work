# webfinger_emit（planning 草稿）

把 `webfinger_src.json` 轉成 `webfinger.json` 的**本機純檔案轉換**工作流。

- 不做網路請求、不登入、不呼叫外部服務。
- 不替 Agent 做撰寫或決策：來源沒給的欄位不臆造，只做格式正規化。
- 狀態：planning（僅草稿，尚未進入 building／evaluating）。

## 檔案

| 檔案 | 說明 |
| --- | --- |
| `emit_webfinger.py` | 主程式：讀 src → 正規化 acct → 組 JRD → 寫 webfinger.json → 寫 md 報告 |
| `webfinger_src.schema.json` | `webfinger_src.json` 的欄位規格（輔助驗證用，非程式碼本體） |

## 需求

- Python 3.10+（僅用標準庫，無第三方依賴）

## 執行

```bash
python3 emit_webfinger.py \
  --input webfinger_src.json \
  --output webfinger.json
```

- `--sample-build`：跑 `testing.md` 內樣本案例並寫入 `eval.json`。
- 結束碼：`0` 成功；非法輸入寫入 `reject.json` 時亦為 `0`（building 案例），`uvx render` 對 `output.out` 拒收時為 `1`；`2` 輸入檔不存在或無法讀取。

## 最小輸入範例

```json
{
  "acct": "alice@Example.ORG.",
  "aliases": ["https://example.org/@alice"],
  "links": [
    { "rel": "http://webfinger.net/rel/profile-page", "href": "https://example.org/@alice" }
  ]
}
```

輸出 `webfinger.json` 的 `subject` 會是 `acct:alice@example.org`（host 小寫、去尾點）。

## 輸出欄位來源（provenance）

| 輸出欄位 | 來源步驟 | 計算方式 |
| --- | --- | --- |
| `subject` | s2 | acct 正規化：local 原樣、host 轉小寫去尾點後重組 |
| `aliases` | s3 | 來源 aliases strip、去重、保序 |
| `links[].rel` | s3 | 來源必填字串，strip |
| `links[].href` / `template` | s3 | 來源二擇一必填，strip |
| `links[]`（來源未給時） | s3 | 以 `https://<host>/` 推導 profile-page 預設連結 |
| 報告內的計數（links／aliases 數量、host） | s5 | 由 s3 產出的 JRD 直接計算，非寫死樣本數字 |

## 語言規則

報告標題、欄位說明與警示文字不寫死單一語言：優先用來源 `lang`，否則偵測資料內容語言（含 CJK → `zh-Hant`，否則 `en`），再依使用者語言呈現。

## 本輪不適用項目

`output_format=md`，無 HTML 與圖表，故不引入 `https://btai.work/sheet.css`／`<main class="sheet">`，也不引入 Apache ECharts 5.5.1。
