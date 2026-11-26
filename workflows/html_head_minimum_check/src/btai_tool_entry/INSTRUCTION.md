# html_head_minimum_check — work runner

## Setup
- Python 3.10+（標準函式庫即可）

## Run
```bash
python run_head_minimum_check.py --input path/to/page.html --output-dir path/to/out
```

## Sample build（testing.md 案例）
```bash
python run_head_minimum_check.py --sample-build
```

## Notes
- 交付 `head_minimum_report.json`；非法輸入寫 `reject.json`（`ok: false`），結束碼 `2`。
- 輸出鍵與規則以 approach-direction 文件為準。