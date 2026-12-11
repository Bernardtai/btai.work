# javaprop_decode_mode (planning draft)

## Scope
- 讀取單一 properties，參數 mode 為 keys、decoded 或 duplicates，輸出鍵清單、還原後的值或重複鍵。
- 交付 `result.json`

## Out of scope
- 多檔
- 多檔批次
- 登入與發布

## Setup
- Python 3.11+
- No external packages required for the first draft.

## Run
```bash
python javaprop_decode_mode.py --input input.properties --mode keys --output result.json
python javaprop_decode_mode.py --input input.properties --mode decoded --output-dir out
python javaprop_decode_mode.py --input input.properties --mode duplicates --output result.json
```

## Result contract (auxiliary JSON)
- mode=keys: { mode, source, encoding, count, keys: string[] }
- mode=decoded: { mode, source, encoding, count, entries: [{ key, value }] }
- mode=duplicates: { mode, source, encoding, count, duplicates: [{ key, count, values: string[] }] }

## Language policy
Contract field names are stable English. User-facing messages, field descriptions, and warnings follow the user language and the data content language; no single UI language is hard-coded.

## Notes
- Reads exactly one input file.
- Does not scan directories, log in, publish, or call the network.
