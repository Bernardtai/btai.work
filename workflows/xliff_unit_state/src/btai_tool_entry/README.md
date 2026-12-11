# xliff_unit_state (planning draft)

Setup: Python 3.10+; no third-party packages; no network.

Run:
    python planning/work/xliff_unit_state/xliff_unit_state.py <xliff_path> <state> --output-dir <dir>

Inputs:
- xliff_path: one .xlf/.xliff file.
- state: exact state to match after normalization.
- output_dir: directory for artifacts; defaults to data/work/xliff_unit_state/output.
- --case-insensitive: optional comparison toggle.
- --include-units: optional matched unit id metadata.

Normalization: Unicode NFC, trim surrounding whitespace, case-sensitive by default; --case-insensitive uses casefold only (no synonym mapping such as needs-review vs needs_review).

XLIFF profiles: 1.2 reads trans-unit state attribute/child state; 2.0 reads unit or descendant segment/ignorable state and counts each unit once.

Outputs: result.json and result.md on success; reject.json on failure.

Language: labels are English fallback in this draft; production must select labels/prose from user language and data content language, not a hardcoded locale.

No batch, no directory scan, no network, no external APIs.
