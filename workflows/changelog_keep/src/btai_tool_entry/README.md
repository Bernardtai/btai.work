# changelog_keep

由 `versions.json` 產生 Keep a Changelog 格式的 `CHANGELOG.md`。

## 需求
- Python 3.11+
- 無外部依賴（僅標準庫）

## 執行
```bash
python changelog_keep.py versions.json -o CHANGELOG.md
```

可選語言覆寫：
```bash
python changelog_keep.py versions.json -o CHANGELOG.md --lang zh
```

## versions.json 格式
```json
{
  "versions": [
    {
      "version": "1.0.0",
      "date": "2026-11-20",
      "sections": {
        "Added": ["...", "..."],
        "Changed": ["..."],
        "Fixed": ["..."]
      }
    }
  ]
}
```

## 邊界
- 不讀取 git。
- 章節標題固定為 Keep a Changelog 英文 Added/Changed/Deprecated/Removed/Fixed/Security；其餘文字依資料與使用者語言。
