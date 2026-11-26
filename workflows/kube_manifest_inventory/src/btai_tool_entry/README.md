# kube_manifest_inventory（規劃草稿）

本檔為 planning 階段第一版草稿，不進 building/evaluating，也不部署套件或主題。

## 用途
- 在本機讀取 `manifest.yaml`。
- 產生 `kube_manifest_inventory.json`，內含資源清單、kind/namespace 計數與警示。
- 另產生 Markdown 摘要 `kube_manifest_inventory_summary.md`（output_format=md 的主要人可讀輸出）。
- 不連線、不登入、不取代 Agent 撰寫或決策。

## 安裝
```bash
python3 -m venv .venv
. .venv/bin/activate
pip install pyyaml jsonschema orjson
```
離線環境請預先備妥上述套件；`orjson` 不可用時草稿會回退到標準 `json`。

## 執行
```bash
python3 kube_manifest_inventory.py \
  --input manifest.yaml \
  --output kube_manifest_inventory.json
```

樣本建置（對照 `planning/ideas/workflows/kube_manifest_inventory/testing.md`）：
```bash
python3 kube_manifest_inventory.py --sample-build
```

## 欄位來源
- `document_count`：YAML documents 總數。
- `resource_count`：有效 mapping documents 轉成的資源數。
- `resources[]`：逐 document 取 `apiVersion`、`kind`、`metadata.name`、`metadata.namespace`、labels、annotations。
- `counts_by_kind`／`counts_by_namespace`：由 `resources[]` 即時計算。
- `warnings`：YAML 解析、缺欄位、schema 驗證訊息。

## 語言規則
報告標題、欄位說明與警示依使用者語言與資料內容語言決定；資料值（kind/name/namespace）保留 manifest 原文，不寫死單一 UI 語言。