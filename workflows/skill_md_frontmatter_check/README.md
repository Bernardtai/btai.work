# skill_md_frontmatter_check

檢查 `name`（kebab）、`description` 非空、正文含至少一個 H1；可選參…

## What it does

檢查 `name`（kebab）、`description` 非空、正文含至少一個 H1；可選參數檢查 `disable-model-invocation`。

## What it does not do

不撰寫技能步驟 不掃描 `scripts/` 內容。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/skill_md_frontmatter_check/workflow.zip` and verify `sha256` matches the catalog (`f1ebb9c6776692fff9d1648b8c180fe27f49ddcf0e927342bfd1515b39fe9231`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/skill_md_frontmatter_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
