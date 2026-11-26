# gitignore_match 規劃草稿

## 狀態
planning 草稿，尚未 building/evaluating。

## 檔案
- gitignore_match.py：第一版 Python 草稿，提供 parse_gitignore、match_paths、render_markdown 與 CLI。

## 安裝
無外部依賴，使用 Python 3.10+。

## 執行
```bash
python3 gitignore_match.py --input paths.json --output ignore_report.json
```

同目錄內有 `.gitignore` 時會自動載入；亦可明確指定：
```bash
python3 gitignore_match.py --input paths.json --output ignore_report.json --gitignore-file .gitignore
```

樣本建置（對照 testing.md oracle）：
```bash
python3 gitignore_match.py --sample-build
```

## 注意
- 不掃描 worktree，只讀取指定輸入。
- 報告語言依 language_hint 與資料內容推斷。
- ignore_report.json 為輔助；主要輸出為 Markdown report。
- 圖表未使用。
