# aasa_emit planning draft

## Scope
- 依 approach-direction 契約處理 aasa.json 並交付 aasa.json。
- 交付 aasa.json

## Setup
Python 3.10+；無第三方依賴。

## Run
python planning/work/aasa_emit/aasa_emit.py --input aasa.json --output-dir out/

## Sample build
python planning/work/aasa_emit/aasa_emit.py --sample-build

## Notes
- 不連線、不登入、不取代 Agent 撰寫或決策。
- --contract 可選，用來指定 approach-direction 契約 JSON；未提供時使用內建最小契約。
