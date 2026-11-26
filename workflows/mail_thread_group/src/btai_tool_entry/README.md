# mail_thread_group planning draft

This folder is a planning-only first version. It does not connect, log in, or replace Agent writing/decision.

## Setup
- Python 3.11+
- No third-party packages required.

## Run
```bash
python mail_thread_group.py --input headers.jsonl --output-dir ./out
```

Sample oracle gate (repo root):
```bash
python planning/work/mail_thread_group/mail_thread_group.py --sample-build --repo-root .
```

## Input
`headers.jsonl`: one JSON object per line. Required `message_id`; optional `references`, `in_reply_to`, `subject`, `from`, `to`, `cc`, `date`.

## Output
`threads.json` with `metadata` and `threads` array. Field provenance:
- `thread_id`: deterministic hash of sorted `message_ids`.
- `message_ids`: normalized input message IDs after graph grouping.
- `normalized_subject`: computed by stripping reply/forward prefixes from input `subject`.
- `participants`: computed from input `from`, `to`, `cc`.
- `date_range`: computed from input `date`.
- `grouping_basis`: `references/in_reply_to` when graph edges exist; otherwise `subject_participants_fallback`.

## Language policy
Outputs preserve the language of input data. Field descriptions, warnings, and user-facing text follow the user language and data content language; no single UI language is hardcoded.
