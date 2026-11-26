# contrast_ratio

計算對比度與 WCAG 門檻

## What it does

The agent has two hex colors and needs WCAG contrast ratio and thresholds.

## What it does not do

不給設計意見

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/contrast_ratio/workflow.zip` and verify `sha256` matches the catalog (`4a385ce449245f604ec72cff7c6cde69b7a650baab349473d86fdfe56e5526f0`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/contrast_ratio/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
