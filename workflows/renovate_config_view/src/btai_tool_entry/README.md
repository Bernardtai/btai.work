# renovate_config_view

Planning draft for the home workflow.

## Setup

No external dependencies. Use Python 3.11+.

## Run

```bash
python renovate_config_view.py --input /path/to/renovate.json --view extends --output result.json
```

or

```bash
python renovate_config_view.py --input /path/to/renovate.json --view packageRules --output-dir out
```

## Notes

- Reads one renovate.json only.
- view must be extends, packageRules, or schedule.
- Writes result.json for the selected section and a Markdown report beside it.
- Language follows the input data and user language; no hard-coded UI language.
