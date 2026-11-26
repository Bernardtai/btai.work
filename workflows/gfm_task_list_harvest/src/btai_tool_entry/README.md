# gfm_task_list_harvest

## Setup
Python 3.11+ required. Uses `document_organize` bridge (no pip dependencies).

## Run
```bash
python3 gfm_task_list_harvest.py --input <doc.md|file_list.json> --output-dir <out_dir>
```

## Outputs
- `tasks.json`: GFM task-list harvest (`schema` `gfm_task_list_harvest/1`)
- `reject.json`: when `file_list.json` has an invalid `files` field (invalid_input case).
- Sidecar files from the input directory are mirrored when the input is `file_list.json`.