# plan_dag_check draft

Run:
python plan_dag_check.py --input plan_dag.json --output-dir out

Outputs:
- out/plan_dag_report.json on success
- out/reject.json on invalid input

Rules:
- Python 3 standard library only.
- No network access.
- Input file is not modified.
- Schema: plan_dag_report/1.
