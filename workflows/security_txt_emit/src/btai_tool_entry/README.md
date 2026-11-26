# security_txt_emit draft

## Setup
Python 3.11+ standard library only. No external packages.

## Run
```bash
python emit_security_txt.py --input security.json --output-dir out
```

This writes `out/security.txt`. It does not sign PGP, deploy, or fetch Canonical URLs.

## Input
See `security.json` example fields in the script. Required: Contact. Optional: Expires, Encryption, Acknowledgments, Preferred-Languages, Canonical, Policy, Hiring, CSAF, Comments, user_language.

## Language policy
Do not hardcode a single UI language. Generated comments and warnings follow `user_language` when present; otherwise follow the language of the input data content.
