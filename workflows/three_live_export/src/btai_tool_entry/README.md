# three_live_export — 規劃階段草稿（第一版）

狀態：planning（構想結論 scope）。**尚未**進入 building／evaluating，本目錄僅為規劃與草稿。

## 這個工作流做什麼

接受使用者或 Agent 已依 three-live 子集規格寫好的**單一** `scene.js`，透過 **three-live-cli** 驗證並依參數匯出**一個**檔案（`png`、`gif`、`glb`、`usdz` 其一）。

- 一次執行、一個輸出檔。
- 先 `validate`（預設開啟），再 `render` 或 `convert`。
- `validate` 未通過時 **fail closed**，不寫出產物。
- 工作流**不**呼叫語言模型、**不**代寫或改寫 `scene.js`。

## 執行環境

- 主要：Node（`npx --yes -p three-live three-live-cli ...`）。
- 次要：Python 僅以 `subprocess` 呼叫同一支 CLI，不在 Python 內重寫渲染。
- 本工作流**不** vendoring 整包 `google/three-live` 或 three.js。

## 安裝與前置

1. 需要可用的 Node.js（含 `npx`）。
2. 需要網路可取得 `three-live` 套件（或事先放入可解析的本地套件來源）。
3. 輸入需為**單一** `scene.js`，且遵守場景契約：不得 `import`（含不得 `import` three）、不得建立 `WebGLRenderer`、使用 `scene.add(...)`、提供 `function animate(t) { ... }`。

## 執行方式（草稿）

Python 薄包裝（`export_scene.py`）以 subprocess 呼叫同一支 CLI：

```bash
python3 planning/work/three_live_export/export_scene.py \
  --input ./scene.js \
  --output-kind glb \
  --output ./model.glb
```

樣本建置（對齊 `testing.md` 與 oracle）：

```bash
python3 planning/work/three_live_export/export_scene.py --sample-build
```

等價的 CLI 呼叫（僅為說明，實作會代為組裝）：

```bash
npx --yes -p three-live three-live-cli validate ./scene.js
npx --yes -p three-live three-live-cli convert ./scene.js -o ./model.glb   # glb / usdz
npx --yes -p three-live three-live-cli render  ./scene.js -o ./preview.png # png / gif
```

## 參數

| 名稱 | 型別 | 必填 | 預設 | 說明 |
| --- | --- | --- | --- | --- |
| `input` | path | 是 | — | 單一 `scene.js` 路徑。 |
| `output_kind` | enum | 是 | — | `png` \| `gif` \| `glb` \| `usdz`，每次只選一種。 |
| `output` | path | 是 | — | 單一輸出檔，副檔名須與 `output_kind` 一致。 |
| `run_validate` | bool | 否 | `true` | 是否先跑 `validate`；失敗則不寫出產物。 |
| `cli_package` | string | 否 | `three-live` | `npx -p` 的套件名。 |

## 輸出

- 單一二進位主檔：`preview.png`／`preview.gif`／`model.glb`／`model.usdz` 其一。
- 另附小型 JSON sidecar（`<輸出檔名>.json`）：記錄 `output`、`output_kind`、`sha256`、`size_bytes`、`contract`。
- Markdown 執行報告：頂部固定含 `## 來源與致謝`，指向 <https://github.com/google/three-live>。

## 語言規則（所有輸出）

報告、欄位說明與警示文字**不得寫死單一 UI 語言**；依「輸入資料內容的語言」與「使用者語言」決定，衝突時以使用者語言優先，無法判定時回退中性英文。

## 來源與致謝

執行引擎與場景契約：[google/three-live](https://github.com/google/three-live)（**Apache-2.0**；**Beta**；**非** Google 官方支援產品）。場景 API 與撰寫規則功勞屬上游，非 BTAI 原創。

本輪為規劃草稿，尚未交付可簽章執行的 btai-tool。
