# toolchain_version_file — 規劃草稿

狀態：planning（尚未進入 building／evaluating）。

## 用途
依 approach-direction 契約處理 `input.json`，交付 `toolchain_versions.json` 與 Markdown 摘要報告。

## 安裝
```bash
python -m pip install jsonschema pydantic
```

## 執行
```bash
python toolchain_versions.py --input input.json --output toolchain_versions.json
```

## Sample 建置（testing.md）
```bash
python toolchain_versions.py --sample-build
```

## 語言規則
報告、欄位說明與警示文字依「使用者語言」與「資料內容的語言」決定；優先使用 `input.json` 的 `default_language`，未提供時由資料內容推斷，不寫死單一 locale。

## 範圍
- 依 approach-direction 契約處理 input.json 並交付 toolchain_versions.json。
- 交付 toolchain_versions.json
- 不連線、不登入、不取代 Agent 撰寫或決策。
