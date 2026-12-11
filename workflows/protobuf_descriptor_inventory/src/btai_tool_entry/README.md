# protobuf_descriptor_inventory (planning draft)

First-version workflow draft. Planning phase only: it does not deploy packages or themes and does not advance to building or evaluating.

## Scope
- One local `.proto` file only, self-contained (no `import` statements).
- Emits `protobuf_descriptor_inventory.json` on success, `reject.json` on validation or compile failure.
- Deterministic: no LLM calls, no on-demand agents, no OpenRouter.

## Setup
- Python 3.9+
- `python -m pip install protobuf`
- `protoc` available on PATH (or passed with `--protoc`)

## Run
- `python inventory.py path/to/service.proto --output-dir out`
- Success: `out/protobuf_descriptor_inventory.json`
- Failure: `out/reject.json` only (`ok: false` plus an `error` string)

## Language policy
- No UI language is hardcoded. Markdown summary labels and warnings follow the user's language; text derived from the proto (names, packages) stays in the language of the data content.

## Tests planned (for the building phase)
- Positive: a minimal proto with one message, one enum, one service yields all three arrays non-empty.
- Negative: a proto containing an `import` line yields `reject.json` and no success inventory.
