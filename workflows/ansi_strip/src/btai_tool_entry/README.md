# ansi_strip 第一版草稿

規劃階段草稿，僅供後續 building/evaluating 使用；本輪不部署、不進 building/evaluating。

## 需求
- Python 3.10+
- 無外部依賴（僅 standard library）

## 執行
```bash
python ansi_strip.py --input log.txt --output plain.txt --report report.md
```

- `--input`：必要，輸入 log.txt 路徑。
- `--output`：選用，預設 plain.txt。
- `--report`：選用，Markdown 摘要路徑；欄位數值皆由本次輸入計算。
- `--lang auto|zh|en`：報告語言策略；auto 會依資料內容是否含 CJK 選擇，不硬編碼單一 UI 語言。

## 範圍
- 剝除 ANSI SGR 控制碼（依 plan.md：`\x1b\[[0-9;]*m`）。
- 交付 plain.txt。
- 不解析日誌語意。
