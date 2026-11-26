# locale_key_diff（planning/work/locale_key_diff/）

比對兩份扁平 locale JSON 的鍵差異，交付 Markdown 主報告與輔助的 `locale_diff.json`。
本目錄僅為 planning 階段的第一版草稿，尚未進入 building / evaluating。

## 範圍
- in scope：比對兩份扁平 locale JSON 鍵差異；交付 locale_diff.json。
- out of scope：不翻譯；巢狀展開（v1 僅接受單層 key -> scalar）。

## 安裝
```
node >= 18
npm i zod lodash handlebars
npm i -D typescript tsx @types/node @types/lodash
```

## 執行
```
npx tsx src/localeKeyDiff.ts ./base.json ./compare.json --out-dir ./out
```

輸出：
- `out/locale_diff.md`：主報告（Markdown），含摘要、統計表與 a_only / b_only / common 清單。
- `out/locale_diff.json`：輔助產物，欄位結構見 `locale_diff.schema.json`。

## 語言政策（所有工作流共用）
鍵名一律原樣輸出（鍵是識別碼，不翻譯）。報告中的自然語言摘要、欄位說明與警示文字，
由 model 步驟依「使用者語言（report_language 屬性或當前對話語言）」與
「資料內容語言（輸入 key/value 的實際文字判定）」決定；兩者衝突時以使用者語言為主並在摘要註明。
程式碼不得寫死任何單一 UI 語言，也不可用 locale=en 之類硬編碼列舉取代判斷規則。

## 資料來源（provenance）
- 報告內所有數字與清單都來自 `computeKeyDiff()` 的集合運算：a_only、b_only、common、union。
- `statsOf()` 只做長度統計，不引入任何樣本或示範數字。
- `locale_diff.json` 的每個欄位都是同一組集合結果的序列化，不得另行估算。

## 後續（尚未執行）
- 巢狀 locale 的遞迴展開為 out of scope，若要支援需另開 workflow。
