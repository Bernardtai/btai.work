# nodeinfo_20_emit workflow draft

## Scope
- 依 approach-direction 契約處理 nodeinfo.json 並交付 nodeinfo.json。
- 交付 nodeinfo.json

## Setup
Python 3.10+。不需網路。第一版只使用 Python 標準函式庫。

## Run
```bash
python emit_nodeinfo.py --input path/to/nodeinfo.json --outdir out
python emit_nodeinfo.py --sample-build
```

## Outputs
- `out/nodeinfo.json`：NodeInfo 2.0 文件，或 house building 指紋報告。
- `out/reject.json`：輸入不合法時（`ok: false` 與明確 `error`）。

## Notes
- 依 [approach-direction](../../ideas/approach-direction.md) 的 `nodeinfo_20_emit` 契約；不連線、不查人數。
