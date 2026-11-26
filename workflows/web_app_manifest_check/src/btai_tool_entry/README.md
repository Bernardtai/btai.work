# web_app_manifest_check

Planning-stage draft for validating `manifest.webmanifest` and producing `manifest_report.json` plus a markdown summary.

## Setup

- Python 3.9+
- Standard library only; no network access is required.

## Run

```bash
python3 main.py --manifest manifest.webmanifest --output-dir .
```

Optional language policy:

```bash
python3 main.py --manifest manifest.webmanifest --output-dir . --language auto
```

## Outputs

- `manifest_report.json` — computed validation report.
- `manifest_report.md` — human-readable summary rendered from the same computed report object.

## Notes

- This draft does not connect to the network, log in, or replace Agent writing/decision-making.
- Report language follows the user language and manifest data language when `--language auto` is used.
