# hreflang_link_check 第一版草稿

## 用途

本機讀取 `page.html`，檢查 `link rel=alternate` 的 `hreflang` 宣告，輸出 `hreflang_report.json`。不連線、不登入、不取代 Agent 撰寫或決策。

## 執行

```bash
python hreflang_link_check.py --input page.html --output-dir out
```

樣本建置（`testing.md` 案例）：

```bash
python hreflang_link_check.py --sample-build --repo-root /path/to/AI-BTAI
```

## 輸出

- `hreflang_report.json`：`schema` 為 `hreflang_link_check/1`，含 `entries`（`hreflang`、`href`）、`errors`、與 `ok`。
- 非法輸入（無可轉換的 body 內容）時寫入 `reject.json`（`ok: false` 與明確 `error`）。

## 規則

- 每條 `hreflang` 須為 BCP 47 或 `x-default`。
- 每條 `href` 須為絕對 `http` 或 `https`。
- 同一 `hreflang` 不可重複；`x-default` 至多一條。