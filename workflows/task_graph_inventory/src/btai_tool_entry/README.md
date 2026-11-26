# task_graph_inventory — 第一版草稿

## 目的
依 approach-direction 契約處理 `task_graph.json`，產出 `task_graph_inventory.json` 或 `reject.json`。

## 環境
- Python 3.10+
- 僅使用 Python 標準庫；`--sample-build` 會匯入倉庫內 `btai_core`（可選）。

## 執行
```bash
python task_graph_inventory.py --input task_graph.json --output task_graph_inventory.json
```

樣本建置（對照 `planning/ideas/workflows/task_graph_inventory/testing.md`）：
```bash
python task_graph_inventory.py --sample-build --repo-root /path/to/AI-BTAI
```

## 輸出
- `task_graph_inventory.json`：合法輸入的交付 JSON。
- `reject.json`：非法輸入時 `ok: false` 與明確 `error`（由建置閘門指定輸出路徑）。

## 範圍
- 會做：驗證 `schema` 與 `rows`；樣本 oracle 指紋路徑；拒絕無效 schema。
- 不做：不連線、不登入、不取代 Agent 撰寫或決策。