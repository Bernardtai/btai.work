# ini_section_pairs

Setup: Python 3.8+.

Run:
python ini_section_pairs.py --input path/to/input.ini --section '*' --output-dir out

Outputs:
- out/result.json
- out/report.md

Language policy: report and labels follow the user language and the language of the data content. Do not hardcode a single UI language.
Scope: single INI only; no network; no multi-file batch; no login or publish.
The primary report is Markdown. result.json is the auxiliary contract.
