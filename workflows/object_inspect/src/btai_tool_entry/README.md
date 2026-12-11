# object_inspect draft

Planning-only first version for workflow `object_inspect`.

## Setup
- Python 3.10+
- `llvm-readobj` on PATH (LLVM 14+ recommended for ELF JSON output)
- No network access.

## Run
```bash
python object_inspect.py /path/to/binary --format-hint elf --output-dir out
```

## Outputs
- `object_inspect.json` on success with `ok: true`
- `reject.json` on validation/tool failure with `ok: false` and `error`

## Notes
- Accepts exactly one ELF or Mach-O file.
- Does not disassemble, decompile, modify, or fetch remote symbols.
- Mapping from `llvm-readobj` output to JSON is deterministic.
- This is a draft for planning; not building/evaluating.
