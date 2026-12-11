# pixelfx planning draft

Offline, single-file CLI draft for normalizing one captured pixel-effects toolkit verification note into canonical JSON.

## Setup

- Python 3.10+
- Standard library only
- No network access
- One input note per run

## Run

```bash
python pixelfx_workflow.py path/to/note.md --output result.json --reject reject.json
```

`--output` and `--reject` may point to deep paths whose parent directories do not exist yet; the directories are created automatically:

```bash
python pixelfx_workflow.py samples/note.md \
  --output artifacts/pixelfx/run/case_ok/result.json \
  --reject artifacts/pixelfx/run/case_ok/reject.json
```

## Behavior

- Reads exactly one note file (markdown or plain text).
- Rejects empty or whitespace-only captures with `empty_capture`.
- Classifies in-scope pixel-effects toolkit verification notes by local markers (`pixelfx`, `pixel-effects`, `pixel effects`, `verification note`); anything else rejects with `out_of_scope:not_a_toolkit_verification_note`.
- Extracts header fields (`toolkit`, `version`, `run_id`, `date`) from `key: value` lines written plainly, as bullets, inside headings, with markdown emphasis, or as key/value markdown table rows.
- Extracts an ordered effect/status checklist from bullet or checkbox items under a `Checklist` / `Effects` / `Verification` marker line or heading, or from an `effect | status` markdown table (separator rows such as `| --- |` are skipped).
- Writes `result.json` on success (includes `source` basename when available).
- Writes `reject.json` with `ok: false` and an `error` list on any rejection.
- Creates missing parent directories for `--output` / `--reject` automatically.
- Exit codes: `0` whenever a `result.json` or a `reject.json` was written (success or normal rejection); non-zero only when no artifact could be produced at all. Unexpected failures are converted into a `reject.json` payload (`internal_error:<ExceptionType>`) instead of a traceback.
- Does not read sibling result files, use the network, or require an agent rewriting the workflow.

## Output fields

- `ok`: boolean success flag from validation.
- `schema_version`: canonical schema version (present on success payloads).
- `source`: input file basename (success payloads).
- `toolkit`, `version`, `run_id`, `date`: parsed header fields.
- `checklist`: ordered effect/status array.
- `error`: rejection or validation messages when `ok` is false: `empty_capture`, `out_of_scope:not_a_toolkit_verification_note`, `missing_header:<key>`, `missing_checklist`, `checklist[i].effect:missing`, `checklist[i].status:invalid:<status>`.

This is planning draft only.