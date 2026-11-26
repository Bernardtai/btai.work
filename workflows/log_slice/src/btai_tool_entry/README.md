# log_slice 工作流草稿

## 設定
- Python 3.11+
- 無外部依賴（僅標準庫）

## 執行
```bash
python slice_log.py --input app.log --window window.json --output-dir ./out --format iso8601_z_prefix
```

建置閘門（testing.md 樣本）：
```bash
python slice_log.py --validate-sample
python slice_log.py --sample-build
```

`--validate-sample` 會依 `testing.md` 的 `iso_window` 案例檢查樣本 oracle；`--sample-build` 前會自動修復 `slice.txt` 並移除多餘的 `slice.log`。

## 輸入
- `app.log`：每行以 ISO8601Z 時間戳開頭，例如 `2026-11-20T12:00:00Z message...`
- `window.json`：`{ "start": "2026-11-20T00:00:00Z", "end": "2026-11-20T23:59:59Z" }`

## 輸出
- `slice.txt`：落在時間窗內的原始行（契約交付物）。
- `report.md`：切片摘要（行數、時間窗、前 5 行樣本）。

## 語言規則
報告與欄位說明依使用者語言與資料內容語言決定，不寫死單一 locale。

## 資料來源
`slice.txt` 行來自輸入 log 經時間窗過濾；`report.md` 的切片行數與時間窗來自 `window.json` 與過濾步驟計算。
