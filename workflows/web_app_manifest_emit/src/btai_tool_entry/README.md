# web_app_manifest_emit — planning draft

Local deterministic workflow draft. No network, no login, no agent decision replacement.

## Setup
- Python 3.10+
- No external packages.

## Run
```bash
python emit_manifest.py --input manifest.json --output-dir out
python emit_manifest.py --sample-build
```

Outputs:
- out/manifest.json（approach 樣本指紋或處理摘要）
- out/manifest.webmanifest（有效 PWA 輸入時）
- out/reject.json（拒絕時）

## Scope
- 依 approach-direction 契約處理 manifest.json 並交付 manifest.json。
- 交付 manifest.json

## Out of scope
- 不連線
- 不登入
- 不取代 Agent 撰寫或決策。

## Notes
Language labels follow user_language or data language. Manifest fields come from parsed input; missing or invalid known fields are reported, not invented.
