# website_prelaunch_precheck

Website prelaunch static precheck

## What it does

The agent has local site source and needs a full static prelaunch report with eight fixed chapters and attribution to modern-web-guidance-src.

## What it does not do

讓呼叫端只跑其中一章 抓取 URL 或開瀏覽器 量測 LCP／INP／CLS 修改原始碼或上傳遙測 取代 link_a11y_report（報告「未檢查」須寫明此事） 把 guide.md 正文寫成 BTAI 原創 安裝包、評測台、search／retrieve、PWA、passkey、裝置端 AI、Wasm、WebMCP

## Input and output

- **Input:** `{"format": "local-site-dir/1", "profile": "path"}`
- **Output:** `md` (see `workflow.json` and tests).

## Run the published package

Download `https://pkg.btai.work/workflows/website_prelaunch_precheck/workflow.zip` and verify `sha256` matches the catalog (`d30164ff78340805a0fdb981507e1befd023906ef037ba7ee82f21b7c07a4e41`). This git tree is source for review; the CDN zip is the runnable artifact (it may include packaging bytes not mirrored here). Do not commit or run from an unverified zip.

Catalog zip URL: `https://pkg.btai.work/workflows/website_prelaunch_precheck/workflow.zip`

Run in a temporary Python or TypeScript environment. Dispose when finished.
