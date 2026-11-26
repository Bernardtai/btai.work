# srcset_descriptor_check（planning 草稿 v1）

本目錄為 `workflow_id = srcset_descriptor_check` 的規劃階段草稿，**尚未進入 building／evaluating**，也尚不可簽章執行。

## 範圍
- in_scope：依 approach-direction 契約處理 `page.html` 並交付 `srcset_report.json`；交付 `srcset_report.json`。
- out_of_scope：不連線、不登入、不取代 Agent 撰寫或決策。

## 檔案
- `src/srcset_check.ts`：第一版草稿。解析 `page.html` 的 `<img>/<source>` srcset 描述元，計算檢查結果，輸出 `srcset_report.json` 與 `report.md`。
- `schema/srcset_report.schema.json`：`srcset_report.json` 的 JSON Schema（規格檔，供 ajv 驗證使用）。

## 環境需求
- Node.js 20 以上（ESM 或 ts-node／tsx 執行）。
- 相依套件（皆為 MIT）：`cheerio`、`ajv`。

```bash
npm init -y
npm i cheerio ajv
npm i -D typescript tsx @types/node
```

## 執行
```bash
npx tsx src/srcset_check.ts ./page.html ./out
# 可選：以使用者語言覆寫報告文字語言
BTAI_REPORT_LANG=zh-Hant npx tsx src/srcset_check.ts ./page.html ./out
```

輸出：
- `out/srcset_report.json`：機器可讀報告（契約依據）。
- `out/report.md`：人可讀 md 摘要，欄位說明與警示文字依語言規則輸出。

## 語言規則
報告標題、欄位說明與警示文字依「使用者語言」（`BTAI_REPORT_LANG`／`user_language`）與「資料內容語言」（`<html lang>` 與內文漢字比例偵測）決定：使用者語言優先，其次資料語言，最後回退 `en`。不得寫死單一 UI 語言。

## 資料準確性
`summary.*`、`findings[].candidates[].descriptor_value`、`findings[].issues[].code/severity` 全部來自本次對輸入的解讀與計算，禁止寫死樣本數字。

## 後續（非本輪範圍）
- 尚未加入測試案例與 golden 比對（屬 evaluating 階段）。
- 尚未定義 CLI 封裝與簽章執行設定（屬 building 階段）。
