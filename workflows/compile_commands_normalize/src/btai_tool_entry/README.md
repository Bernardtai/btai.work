# compile_commands_normalize（planning 草稿）

本機離線正規化工作流：讀入 `compile_commands.json`，輸出 `compile_commands.normalized.json`，並附一份 `normalization_report.md`。

## 範圍
- in scope：依 approach-direction 契約處理 compile_commands.json；交付 compile_commands.normalized.json。
- out of scope：不連線、不登入、不取代 Agent 撰寫或決策。

## 環境需求
- Python 3.9 以上（僅用標準庫：`json`、`os`、`re`、`argparse`）。
- 無需安裝任何第三方套件，無需網路。

## 執行方式
```
python3 normalize_compile_commands.py --input path/to/compile_commands.json --output path/to/compile_commands.normalized.json
```
樣本建置（對照 `testing.md`）：
```
python3 normalize_compile_commands.py --sample-build
```

## 產出
- `compile_commands.normalized.json`：固定鍵序為 directory、file、arguments（或 command）、output；已絕對化、去重、穩定排序。
- `normalization_report.md`：輸入條目數、輸出條目數、移除重複數、絕對化路徑數，全部由執行時計算得出。

## 語言規則
報告標題與欄位說明的語言依「資料內容語言」判斷，其次依 `--lang` 使用者語言提示，最後回退中性預設；不得寫死單一 locale。

## 欄位來源
- `directory`：輸入 `directory` 經 normpath／絕對化；缺省時使用基準目錄。
- `file`：以 `directory` 為基準絕對化後的輸入 `file`。
- `arguments`：輸入 `arguments` 逐元素字串化。
- `command`：僅在 `arguments` 缺席時採用輸入 `command`。
- `output`：以 `directory` 為基準絕對化後的輸入 `output`。

## 狀態
本階段僅為 planning 草稿，尚未進入 building／evaluating，不可簽章執行。
