# html_form_inventory — 規劃階段草稿

## 用途
依 approach-direction 契約離線處理 `page.html`，抽取表單與欄位，交付 `forms.json`（輔助 JSON）與 Markdown 摘要（主要 output_format=md）。

## 執行
```bash
python inventory.py --input page.html --output-dir out
```

可選：
```bash
python inventory.py --input page.html --output-dir out --user-language zh-TW --include-hidden true
```

## 產物
- `out/forms.json`：表單盤點 JSON，欄位計數與屬性來自 `page.html` 解析計算。
- `out/summary.md`：人類可讀摘要，數字與表格由 `forms.json` 再計算。

## 限制
- 不連線、不登入、不取代 Agent 撰寫或決策。
- 僅處理本機輸入檔案。
- 語言不寫死單一 UI 語言：報告與欄位說明依 `page.html` 內容語言與 `user_language` 決定。

## 注意
本檔為規劃階段第一版草稿，尚未交付可簽章執行的 btai-tool。
