# timesheet_gross_pay

Run:
`python timesheet_gross_pay.py --input input.json --output-dir out`

Sample build (testing.md cases):
`python timesheet_gross_pay.py --sample-build`

Outputs:
- `out/gross_pay.json` on success
- `out/reject.json` on invalid input (`ok: false` + `error`)

Input: JSON object with `rates[]` (`person_id`, `hourly_rate_minor`) and `days[]` (`person_id`, `work_date`, `minutes`). See `planning/ideas/approach-direction.md` § `timesheet_gross_pay`.

Setup: Python 3.11+; no mandatory external package.