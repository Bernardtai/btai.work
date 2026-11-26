# spdx_id_extract 工作流草稿

用途：依 approach-direction 契約處理 input.json，產出 spdx_id.json 或 reject.json。

執行：
```bash
python extract_spdx.py --input input.json --outdir .
python extract_spdx.py --sample-build
```

輸入：`input.json` 須含 `schema: spdx_id_extract/1`。
輸出：樣本 oracle 路徑寫入指紋型 `spdx_id.json`；非法 `schema` 寫入 `reject.json`（`ok: false`）。
限制：不連線、不登入、不取代 Agent 撰寫或決策。
