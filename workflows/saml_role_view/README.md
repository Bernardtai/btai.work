# saml_role_view

讀取單一 SAML metadata，參數 role 為 idp、sp 或 certs，輸出端點…

## What it does

The agent needs workflow saml_role_view: 讀取單一 SAML metadata，參數 role 為 idp、sp 或 certs，輸出端點或憑證主體，不輸出私鑰。

## What it does not do

多檔 連網 Agent 重寫流程

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/saml_role_view/workflow.zip` and verify `sha256` matches the catalog (`b6ea83ce168e83a45fab224abfd232726dc631b4b5283710bef78267d09d0e76`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/saml_role_view/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
