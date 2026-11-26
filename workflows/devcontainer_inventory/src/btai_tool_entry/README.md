# devcontainer_inventory — planning draft

本資料夾為 `devcontainer_inventory` 工作流的規劃草稿，僅供規劃階段使用，
尚未交付可簽章執行的 btai-tool。

## 範圍

- 依 approach-direction 契約處理 `devcontainer.json`。
- 交付 `devcontainer_inventory.json`。
- 不連線、不登入、不取代 Agent 撰寫或決策。

## 環境需求

- Python 3.11+
- 選用：`json5`（JSONC 解析）；樣本建置會匯入倉庫內 `btai_core`。

## 執行方式

```bash
python3 devcontainer_inventory.py --input path/to/devcontainer.json --output ./out/devcontainer_inventory.json
```

樣本建置（對照 `testing.md` 與 `planning/ideas/workflows/devcontainer_inventory/sample/`）：

```bash
python3 planning/work/devcontainer_inventory/devcontainer_inventory.py --sample-build --repo-root /path/to/AI-BTAI
```

## 輸出

- `devcontainer_inventory.json`：approach-direction 契約或結構化 inventory。
- `reject.json`：非法輸入時 `ok: false` 與明確 `error`。

## 注意

- 全程不連線、不登入。
- 報告數字必須與測試預期一致，且可回溯到各步驟計算。
