# gfm_task_list_harvest

自 `doc.md` 或 `file_list.json` 擷取 `- [ ]`／`- [x]`…

## What it does

自 `doc.md` 或 `file_list.json` 擷取 `- [ ]`／`- [x]` 列與行號、所屬標題脈絡。

## What it does not do

不標記完成優先級 不刪除原文任務列。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/gfm_task_list_harvest/workflow.zip` and verify `sha256` matches the catalog (`4b50bec9eb5ae4a3aa8714d6bef36f6292822f83feb49952b0b7413be976664f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/gfm_task_list_harvest/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
