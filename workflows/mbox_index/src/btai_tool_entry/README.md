# mbox_index planning draft

## Scope
- Index mbox headers only: From, Date, Subject.
- Deliver auxiliary mbox_index.json and primary Markdown index report.
- Do not summarize message bodies.

## Setup
- Python 3.11+
- No external dependencies.

## Run
```bash
python3 mbox_index.py /path/to/mail.mbox --output-dir ./out --user-language zh-Hant
```

## Outputs
- out/index.md: Markdown index report (auxiliary).
- out/mbox_index.json: schema `mbox_index/1` with `messages` (`from`, `date`, `subject`).

## Language policy
- Use --user-language when provided.
- Otherwise infer from From/Subject data content.
- Labels and warnings follow the chosen language; no single hardcoded UI language.

## Field provenance
- from, date, subject: parsed header values from mbox From-separated messages.
- message_count, missing_headers, date_range, top_senders: computed from parsed records.
- Markdown and JSON values come from the same computed records.

## Notes
- This is planning-stage draft only.
- Body text is skipped and not summarized.
