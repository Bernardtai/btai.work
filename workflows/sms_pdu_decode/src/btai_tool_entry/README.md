# sms_pdu_decode

Run:
python sms_pdu_decode.py --input pdus.txt --output parts.jsonl [--report pdu_report.md]

Sample build:
python sms_pdu_decode.py --sample-build --repo-root /path/to/AI-BTAI

Setup:
Python 3.11+ with standard library only.

Notes:
This workflow decodes SMS PDUs from pdus.txt and writes pdu_summary.json plus a Markdown report. It does not connect to a network, log in, or replace Agent writing/decisions.
