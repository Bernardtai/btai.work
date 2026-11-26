# aasa_check 草稿

第一版規劃草稿，僅放在 `planning/work/aasa_check/`，尚未進入 building 或 evaluating。

## 執行

```bash
python aasa_check.py --input apple-app-site-association --outdir out
```

樣本建置（`testing.md` 案例）：

```bash
python aasa_check.py --sample-build
```

## 產出

- `aasa_report.json`（主要交付）
- `reject.json`（非法輸入時）

## 說明

本機固定變換，不連線、不登入、不取代 Agent 撰寫或決策。數值皆由 `apple-app-site-association` 計算。