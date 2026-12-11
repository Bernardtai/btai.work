# elf_ident_field - planning draft

Revised version of the existing `data/work/elf_ident_field/` files (README.md, elf_ident_field.py).
This draft updates them in place; it does not replace the old behaviour.

## What it does

Given **one** ELF path plus **one** `e_ident` identification field name
(`EI_CLASS`, `EI_DATA`, `EI_VERSION`, `EI_OSABI`, `EI_ABIVERSION`, plus the
`EI_MAG0..3` / `EI_PAD` bytes), the tool validates the file is a readable ELF,
locates the identification byte, and writes a stable JSON result.

The same numbers are also rendered into a short markdown report
(`report.md`), which is the primary human-readable deliverable.

## What it does NOT do

* no program headers, section headers, symbols, relocations or debug info
* no multiple files, batch directories, or non-ELF inputs
* no modification of the ELF, no segment extraction, no dynamic analysis
* no field names outside the ELF identification block

## Run

```bash
python elf_ident_field.py /bin/ls EI_CLASS
python elf_ident_field.py /bin/ls elfd ata --lang zh-Hant
python elf_ident_field.py ./a.out EI_OSABI --out /tmp/result.json --report /tmp/report.md
```

Exit code `0` on success, `2` on any input/validation error (the error is also
written to `result.json` with `"ok": false`).

## Outputs

`result.json`

```json
{"ok": true, "field": "EI_CLASS", "index": 4, "raw": 2, "value": "ELFCLASS64"}
```

`report.md`

```markdown
# ELF identification field report

- **file**: `/bin/ls`
- **field**: `EI_CLASS`
- **index**: 4
- **raw**: 2 (0x02)
- **value**: ELFCLASS64
```

## Language rule

Report titles, field labels and error messages are chosen from a message table
keyed by the resolved language: `--lang`, otherwise `LC_ALL` / `LC_MESSAGES` /
`LANG`, otherwise English. Decoded ELF constants (ELFCLASS64, ELFDATA2LSB, ...)
keep the ABI's canonical spelling so the `value` column never depends on the
message language.

## Scope contract

Only the 16-byte `e_ident` block is ever read. Everything else in the ELF is
out of scope and is intentionally not parsed.

## Testing notes

Fixed oracles for a later phase:

* `elf_path` missing -> `ok: false`
* file shorter than 16 bytes -> `ok: false`
* first 4 bytes != `0x7f 45 4c 46` -> `ok: false`
* `EI_CLASS` on a 64-bit little-endian ELF -> index 4, raw 2, value "ELFCLASS64"
* `EI_DATA` on the same file -> index 5, raw 1, value "ELFDATA2LSB"
* `EI_ABIVERSION` -> index 8, value `null` (no named decode in the spec)
