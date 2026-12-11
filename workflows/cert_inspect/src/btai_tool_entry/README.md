# cert_inspect 第一版草稿

## 執行
```bash
python cert_inspect.py --input cert.pem --output cert_report.json
```

建置閘道使用 `--output-dir`（於目錄內寫入 `cert_report.json`）：
```bash
python cert_inspect.py --input cert.pem --output-dir ./out
```

## 樣本建置
```bash
python cert_inspect.py --sample-build
```

## 環境
Python 3.10+；依系統 `openssl` CLI 離線解析 PEM（不連線、不驗鏈）。

## 範圍
讀取單一 PEM 憑證的 subject、`not_after` 與 SAN；若無 Subject Alternative Name 擴充，以 subject CN 填入 `sans`。

## 輸出
`cert_report.json`（schema `cert_inspect/1`）。