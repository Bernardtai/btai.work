# sms_segment planning draft

Run with Python 3.10+.
No network, no login, no agent replacement.

Setup:
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt

Run:
python sms_segment.py --input text.txt --output segments.json --report segments_report.md --user-language zh

Inputs:
- local text.txt
- optional approach_direction.json

Outputs:
- segments.json
- optional segments_report.md

Language rule:
Report labels follow --user-language or detected data language.

Files:
- sms_segment.py
- INSTRUCTION.md
