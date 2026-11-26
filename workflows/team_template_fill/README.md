# team_template_fill

依 template_id 將 JSON 欄位填入團隊 Markdown 模板

## What it does

The agent has field JSON and template_id pr|adr|issue|release for filled Markdown.

## What it does not do

不發明缺欄 不拆成多 id

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `md` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/team_template_fill/workflow.zip` and verify `sha256` matches the catalog (`124e49a95f9dbec66458b9b122d7d9814828843eae90b0c192a033db50be2a15`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/team_template_fill/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
