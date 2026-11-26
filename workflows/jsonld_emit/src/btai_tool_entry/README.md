# jsonld_emit

依 approach-direction 契約處理 `fields.json`，交付 `structured.jsonld.json`（與需要時的 `structured.jsonld`）。

## 執行

```bash
python3 main.py --input /path/to/fields.json --output-dir /path/to/out/
```

樣本建置（`testing.md` 案例）：

```bash
python3 main.py --sample-build --repo-root /path/to/AI-BTAI
```

## 不做

不連線、不登入、不取代 Agent 撰寫或決策。