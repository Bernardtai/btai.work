# dependency_sbom 第一版草稿

## 用途
由 requirements.txt 或 lock 檔產生 CycloneDX-like sbom.json，不查 registry。

## 執行
python3 dependency_sbom.py <input-file> --output-dir <dir>

樣本建置（對照 `planning/ideas/workflows/dependency_sbom/sample/`）：

python3 dependency_sbom.py --sample-build

## 注意
- 授權未知時 licenses 為空陣列。
- 本檔為 planning 草稿，尚未 building/evaluating。
- 語言依使用者語言與資料內容語言決定。
