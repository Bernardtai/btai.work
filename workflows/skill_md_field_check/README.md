# skill_md_field_check

讀取 SKILL.md，參數 check 指定檢查種類（name_slug、scripts、ex…

## What it does

讀取 SKILL.md，參數 check 指定檢查種類（name_slug、scripts、example_fences 等），輸出 skill_md_check.json。

## What it does not do

不撰寫技能步驟 不執行 scripts。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/skill_md_field_check/workflow.zip` and verify `sha256` matches the catalog (`bade1635056a499aa66fa9a7d02c7b343a37c149107fd2bc1c8f29f3c8beaa21`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/skill_md_field_check/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
