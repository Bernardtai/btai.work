# multipart_report_parse first-version planning draft

Run:

    python main.py --input message.eml --output report.json --summary summary.md

Setup notes:
- Requires Python 3.10+.
- No network, no login, no Agent writing/decisions.
- Optional: pip install jsonschema if stricter validation is added later.

Language policy:
- Report text, field explanations, and warnings follow the data-content language and user language.
- If --user-language is provided, it overrides UI language; otherwise UI language follows the inferred content language from Subject and text/plain body.
- Do not hard-code a single UI locale.

Provenance:
- headers, parts, attachments: from parse_eml MIME parsing.
- summary counts: from build_report counts over parsed parts, attachments, text chunks.
- warnings: from parser charset issues and validate_report checks.
- summary.md: generated from validated report.json by write_outputs.
