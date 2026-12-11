# cron_future_runs draft

Run:
python3 tool.py --input FILE --output-dir DIR

Input JSON object:
- cron: five-field cron string
- start: ISO-8601 UTC timestamp
- count: positive integer

Outputs:
- DIR/result.json on success: {'ok': true, 'runs': ['...Z', ...]}
- DIR/reject.json on invalid input: {'ok': false, 'error': '...'}
Exit codes: 0 success, 2 invalid input.

Setup: Python 3.9+ standard library only; no network or third-party packages.
