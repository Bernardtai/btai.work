# sri_hash_file（planning 草稿）

計算**單一檔案**的 Subresource Integrity token，並寫出 `integrity.txt`。

## 範圍

- 做：計算單檔 SRI token；交付 `integrity.txt`。
- 不做：不改 HTML、不抓 URL；SHA-256 十六進位指紋由 `file_fingerprint` 負責。

## 執行環境

- Python 3.11+（只用標準函式庫：`hashlib`、`base64`、`argparse`、`pathlib`、`json`）
- 不需要網路連線

## 安裝 / 設定

不需要安裝任何套件。直接以 Python 執行：

```bash
python3 sri_hash_file.py --input assets/asset.js --output-dir dist
```

## 用法

```bash
python3 sri_hash_file.py --input <path> [--output-dir <dir>] [--output integrity.txt] \
    [--algorithms sha384] [--eol lf|crlf] [--lang zh-TW]
```

| 參數 | 必填 | 預設 | 說明 |
| --- | --- | --- | --- |
| `--input` | 是 | — | 來源檔路徑（單一檔案）。 |
| `--output-dir` | 否 | `.` | 交付物輸出目錄。 |
| `--output` | 否 | `integrity.txt` | 交付檔名。 |
| `--algorithms` | 否 | `sha384` | 逗號分隔，可選 `sha256`、`sha384`、`sha512`。 |
| `--eol` | 否 | `lf` | `lf` 或 `crlf`。 |
| `--lang` | 否 | 系統 locale | 執行紀錄訊息語言。 |

## 產生什麼

- `integrity.txt`：每個演算法一行，格式 `"<algo>-<base64 digest>"`。
- stdout：執行紀錄 JSON（`input`、`bytes`、`algorithms`、`tokens`、`output_path`）。

## 欄位來源（與測試預期一致）

- `bytes`：讀取檔案時累計的位元組數。
- `tokens[i]`：`base64(hashlib.new(algo, 檔案二進位內容).digest())`，前置 `algo-`。
- 同一檔案、同一演算法必產生相同 token；任何內容變更都會改變 token。

## 語言規則

不寫死單一 UI 語言：執行紀錄的標題與欄位說明依使用者語言（`--lang` 或系統 locale）輸出；token、檔名、演算法名稱等資料內容一律原樣呈現、不翻譯。

## 非目標

- 不修改任何 HTML 檔案。
- 不下載或抓取任何 URL。
- 不輸出 SHA-256 十六進位指紋（屬 `file_fingerprint` 工作流）。
