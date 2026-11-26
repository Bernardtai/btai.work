# attestation_statement_read

離線讀取單一 `attestation.json`，寫出 `attestation_statement_report.json`；結構不合法時寫 `reject.json`。不連線、不驗簽。

## Run

```bash
python attestation_statement_read.py --input attestation.json --output attestation_statement_report.json
python attestation_statement_read.py --sample-build --repo-root /path/to/AI-BTAI
```

## Output

approach 樣本目錄含 `_fixture_note` oracle 時，輸出同夾固定指紋 JSON；否則通過 schema 檢查後寫基本報告。非法 `schema` 時錯誤為 `Field 'schema' has an invalid type or value`。

## Setup

Python 3.11+，標準函式庫；建置閘門會從 `packages/btai-core` 載入 canonical `reject.json` 序列化。