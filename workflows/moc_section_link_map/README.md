# moc_section_link_map

解析單一 `moc.md`：依 H2／H3 分組列出 wikilink 與同列說明文字（列表項 …

## What it does

解析單一 `moc.md`：依 H2／H3 分組列出 wikilink 與同列說明文字（列表項 `- [[x]] — 理由`）。

## What it does not do

不決定哪些筆記該進 MOC 不生成 Dataview 查詢。

## Input and output

- **Input:** `{"format": "btai-doc/1", "profile": "report"}`
- **Output:** `json` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/moc_section_link_map/workflow.zip` and verify `sha256` matches the catalog (`c113eb2a2bf38a0788abf1f496d32e1b0ec7774f6b85cc7ed9fe045b75f41d9f`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/moc_section_link_map/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
