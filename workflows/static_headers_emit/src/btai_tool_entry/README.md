# static_headers_emit

## 設定
- Python 3.8+
- 無需額外安裝

## 執行
```bash
python emit_headers.py --input headers.json --output headers.txt
```

樣本建置（對照 `testing.md`）：
```bash
python emit_headers.py --sample-build --repo-root /path/to/AI-BTAI
```

## 說明
讀取 `headers.json`，驗證 `schema` 後依 approach-direction 契約輸出 Cloudflare 風格的 `headers.txt` 與同名內容的 `_headers`；非法輸入寫入 `reject.json`。
