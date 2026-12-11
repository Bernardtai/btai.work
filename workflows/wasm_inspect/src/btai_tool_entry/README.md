# wasm_inspect planning draft

Run from this folder:

python wasm_inspect.py path/to/module.wasm --output-dir out

Alternatives: `--input` / `--wasm path/to/module.wasm`; optional `--wasm-tools` (or `WASM_TOOLS` env).

Dependencies:
- Python 3.10 or newer
- wasm-tools on PATH, `WASM_TOOLS`, `--wasm-tools`, or auto-vendored to `bin/wasm-tools` on first run (linux x86_64/aarch64)

Outputs:
- out/wasm_inspect.json on success
- out/reject.json on rejection
- out/report.md with the required top section ## 來源與致謝（https://github.com/bytecodealliance/wasm-tools）

Scope notes:
- Does not execute the module.
- Does not use objdump.
- Does not use WIT mode for core modules.
