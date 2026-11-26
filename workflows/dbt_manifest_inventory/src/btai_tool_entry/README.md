# dbt_manifest_inventory 第一版草稿

## 範圍
- 依 approach-direction 契約處理 manifest.json 並交付 dbt_manifest_inventory.json。
- 交付 dbt_manifest_inventory.json

## 非範圍
- 不連線、不登入、不取代 Agent 撰寫或決策。

## 執行環境
- Python 3.10+
- 無外部依賴套件

## 使用方式
python build_inventory.py --input /path/to/manifest.json --output dbt_manifest_inventory.json --language auto

## 樣本建置
python build_inventory.py --sample-build

## 輸出
- dbt_manifest_inventory.json
- 欄位來源：metadata 取自 manifest.metadata；summary 計數取自 nodes/sources/macros/docs/exposures/metrics 長度；nodes/sources 清單由各資源物件抽取。
- 語言規則：--language auto 時依資料內容是否含 CJK 判斷；亦可用 BCP-47 提示；不寫死單一 UI 語言。
