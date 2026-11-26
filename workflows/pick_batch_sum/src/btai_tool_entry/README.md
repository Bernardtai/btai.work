# pick_batch_sum 工作流草稿

## 目的
依 approach-direction 契約處理 input.json 並交付 pick_batch.json；非法輸入則寫入 reject.json。

## 安裝
- Python 3.10 以上
- 第一版僅使用標準庫，無需額外安裝第三方套件

## 執行
```bash
python pick_batch_sum.py --input input.json --output-dir out
```

樣本建置（對照 `planning/ideas/workflows/pick_batch_sum/testing.md`）：
```bash
python pick_batch_sum.py --sample-build
```

## 輸出
- `out/pick_batch.json`：成功時的主交付物
- `out/reject.json`：輸入不符合 schema 時（`ok: false` 與明確 `error`）

## 備註
- 不連線、不登入。