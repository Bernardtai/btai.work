# unprompted — design gate audit normalize

Run:

`python normalize.py --input <path> [--output-dir <dir>]` or `--input-dir <dir>`

Inputs: `design_gate_audit.json` preferred, otherwise `audit_report.md` with the first ```json fence.

Outputs: `result.json` on success; `reject.json` on `invalid_input`.

Constraints: single capture only; no network; no sibling result file; no multiple files; no agent rewriting the workflow.

Language: warnings and generated text follow the user language when provided, otherwise the data content language; original input messages are preserved.
