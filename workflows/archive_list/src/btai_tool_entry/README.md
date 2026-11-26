# archive_list — planning/work draft

This folder is the first-version planning draft for the archive_list workflow.

## Scope
- Read one `.zip`, `.tar`, `.tar.gz`, or `.tgz`
- List member paths and uncompressed sizes
- Write `archive_list.json`
- Do not extract archive members

## Setup
- Python 3.10+
- No third-party packages; uses Python standard library `zipfile`, `tarfile`, `json`

## Run
```sh
python archive_list.py bundle.zip --output-dir .
# optional language hint for warnings:
python archive_list.py bundle.zip --output-dir . --user-language zh-Hant
```

## Output
`archive_list.json` with `schema: archive_list/1`, `archive` set to the detected kind (`zip`, `tar`, or `tar.gz`), `members` in central-directory order, and `member_count`.
For zip members, `compressed_size` is included; for tar members it is omitted.

## Language rule
Warning text uses user_language when provided. Otherwise it is chosen by data content: CJK text in the archive filename or member paths selects zh-Hant, otherwise en. JSON field names follow the archive_list/1 schema and are not UI-language dependent.

## Not in scope
- Extraction or rewriting members
- Parsing member file contents
- Batch scanning multiple archives or a directory tree
