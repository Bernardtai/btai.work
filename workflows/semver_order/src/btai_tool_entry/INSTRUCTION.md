# semver_order 草稿

## 範圍
- in scope: 排序版本並標無效；交付 semver_sorted.json
- out of scope: 不 bump

## 設定
Python 3.10+，無第三方依賴。

## 執行
```bash
python semver_order.py --input versions.json --output semver_sorted.json --report semver_order_report.md
```
可選 `--language zh-Hant` 或 `--language en`。

## 輸入
versions.json:
```json
{"versions":["1.0.0","1.0.0-alpha","not-a-version"],"options":{"language":"zh-Hant"}}
```

## 輸出
- semver_sorted.json: `{"sorted":[...],"invalid":[...]}`
- semver_order_report.md: Markdown 摘要，語言依使用者語言與資料內容語言決定。

## 規則
- SemVer 子集：major.minor.patch，可選 pre-release 與 build。
- pre-release 低於正式版；build metadata 不參與排序。
- 不執行版本 bump。
