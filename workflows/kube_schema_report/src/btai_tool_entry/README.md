# kube_schema_report (planning draft)

Planning-only draft for workflow_id=kube_schema_report. This is under `planning/work/kube_schema_report/`; it is not a deployed package.

## Scope
- Validate Kubernetes manifest YAML with local kubeconform schemas.
- Deliver `kube_schema_report.json`.
- Markdown report must include `## 來源與致謝（https://github.com/yannh/kubeconform）` at top.
- Does not download schemas, does not apply to cluster, and fails closed if `schema_dir` is missing.

## Setup
- Python 3.11+
- Install kubeconform CLI (Apache-2.0) and ensure it is on PATH.
- Install PyYAML: `python -m pip install pyyaml`
- No network access is required for validation; schemas must be local.

## Run
`python kube_schema_report.py --input ./manifest.yaml --schema-dir ./schemas --output-dir ./out --language auto`

Outputs:
- `out/kube_schema_report.json`
- `out/kube_schema_report.md`

## Notes
- Update the existing `data/work/kube_schema_report/kube_schema_report.py` incrementally rather than replacing it wholesale.
- JSON keys remain English identifiers; explanation text follows user/data language.
