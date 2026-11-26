# k8s_kep_metadata_yaml_parse

讀取 metadata.yaml，依 kubernetes/community 慣例產出 kep…

## What it does

讀取 metadata.yaml，依 kubernetes/community 慣例產出 kep_metadata.json。

## What it does not do

不連線 不代寫內容 不替使用者做分類或風格取捨。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/k8s_kep_metadata_yaml_parse/workflow.zip` and verify `sha256` matches the catalog (`c30bff6c7e7ad89699075e4b8cb7a0a816d6b144a161d16ddda36428caaeb6cb`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/k8s_kep_metadata_yaml_parse/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
