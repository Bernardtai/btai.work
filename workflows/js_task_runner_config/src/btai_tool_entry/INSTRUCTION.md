# js_task_runner_config（planning 草稿 v1）

固定變換工作流：讀取本機 `turbo.json`，輸出 `js_task_runner_config.json`（輔助）與 `report.md`（主要交付格式）。

## 範圍
- in scope：依 approach-direction 契約處理 turbo.json 並交付 js_task_runner_config.json；交付 js_task_runner_config.json。
- out of scope：不連線、不登入、不取代 Agent 撰寫或決策。本工具只做本機檔案讀寫與確定性欄位推導，不呼叫任何網路 API、不讀取憑證、不替 Agent 決定任務內容或決策。

## 安裝
```
npm install
```

## 執行
```
npx tsx src/index.ts <path/to/turbo.json> --out out --lang zh-Hant
```

- 參數順序：輸入路徑請放在第一個位置參數。
- 未指定 `--lang` 時讀取環境變數 `BTAI_LANG`；都沒有時由資料內容語言推斷。
- 輸出：`<out>/js_task_runner_config.json`、`<out>/report.md`。
- 設定 `BTAI_DRY_RUN=1` 只計算不寫檔，方便與 testing oracle 比對。

## 語言政策
不得寫死單一 UI 語言。報告標題、欄位說明、警示文字皆由 `src/lang.ts` 依「使用者語言 > 資料內容語言 > en」鏈結解析；未知語言標籤回退至資料語言字典，最後才回退英文。

## 欄位來源（provenance）
每個輸出欄位對應的計算步驟見 `spec/field-provenance.json`。報告中的任務數、清單、順序與 warning 皆來自本次輸入的計算，未寫死任何樣本或示範數字。

## 檢查
```
npm run check
```
