# mailto_build (planning draft)

## What it does
Reads `draft.json` and writes one complete `mailto:` URI plus length checks.

Success outputs:
- `mailto.txt`: single-line percent-encoded URI.
- `check.json`: `length`, `recipient_count`, `over_2000`.

Invalid input writes `reject.json` (`ok: false` and an explicit `error`) with exit 0.

The workflow does not open a mail client, does not accept attachments, does not truncate the URI, and rejects CR/LF in fields.

## Setup
Python 3.11+ standard library only.

## Run
```bash
python mailto_build.py --input draft.json --output-dir out
python mailto_build.py --sample-build
```

## Fields (approach-direction)
- `to` required: array of addr-spec strings or `{name, address}` objects.
- `cc`, `bcc` optional: same address forms.
- `subject`, `body` optional: strings without CR/LF.
- `attachments` is rejected because attachments are out of scope.
