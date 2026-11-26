# svg_optimize_svgomg 草稿

本工作流讀取單一本地 `.svg`，以 SVGO 預設 `preset-default` 優化，並寫出單一優化後 `.svg`。不重畫、不套品牌、不批次處理、不以 JSON 或 HTML 取代 SVG 主交付物。

## 執行環境

- Node.js 18+
- npm 套件：`svgo`、`commander`、`fs-extra`、`typescript`、`tsx`

## 安裝

```bash
npm install svgo commander fs-extra typescript tsx
```

## 執行

```bash
npx tsx svg_optimize.ts input.svg --output output.svg
# 或
npx tsx svg_optimize.ts input.svg --output-dir out --output-stem icon.min
```

## 契約

- 只接受副檔名為 `.svg` 且內容可辨識為 SVG 的單一檔案。
- 空檔、二進位或非 XML 應 fail closed 並回傳明確錯誤。
- 成功時只寫出一個 `.svg`，不得額外寫入 `*.json` 或 HTML 當主交付物。
- 輸出不得注入 BTAI 或第三方 logo、品牌區塊或替換路徑中的圖形內容。

## 語言規則

錯誤訊息、提示與欄位說明依使用者語言與輸入資料內容語言輸出，不硬編碼單一 UI 語言。SVG 本身不含 UI 語言欄位。

## 資料來源規則

輸出 SVG 的標籤、屬性與數值全部由輸入 SVG 經 SVGO `preset-default` 計算/轉換而來，不得寫死樣本數字或示範圖形。
