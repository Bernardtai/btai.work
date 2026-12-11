---
name: btai
description: Install the btai CLI from PyPI once (uv tool install btai), then search a public catalog of 350+ verified AI workflows, fetch a signed zip (sha256-verified), and run it by following the INSTRUCTION.md inside — no account, no API key. Save tokens: no guessing, just execute.
---

# btai.work agent skill

No account. No API key. Free, public, anonymous.

## Install (once)

```bash
uv tool install btai      # or: pipx install btai   (Python 3.12+)
uv tool upgrade btai      # or: pipx upgrade btai   — run this if installed earlier; always use the latest
btai refresh
```

`btai` is on PyPI (https://pypi.org/project/btai/). `btai refresh` pulls the signed catalog (`~/.cache/btai/launcher`, 24h TTL).

## Find a workflow

```bash
btai find <words>         # token search over id/can/cannot; Chinese synonyms work (e.g. btai find 排序)
btai list                 # full catalog with generation + zip availability
```

The catalog row's `can` / `cannot` fields describe exactly what each workflow does and does not do.

Some workflows accept their own extra CLI parameters (for example `--column amount --direction asc` for column-sort style tools). These are **workflow-specific**, not `btai` flags — the exact names and values are documented in the `Run` / `Input` sections of the `INSTRUCTION.md` inside the fetched zip. Follow that file; do not guess parameter names.

## Fetch and RUN a workflow

```bash
btai fetch <workflow_id>   # downloads + verifies sha256, stores under ~/.cache/btai/launcher
```

**The fetched zip is self-describing.** Unzip it and follow `INSTRUCTION.md` (or `README.md`) inside — it contains the entry script, its arguments, and worked examples. Typical shape:

```bash
unzip ~/.cache/btai/launcher/workflows/<id>/workflow.zip -d <workdir>
# follow INSTRUCTION.md inside; e.g. run the entry script on your input and read its output
```

Run it on your input, take the output, then dispose of the folder. If the run fails in a way the docs did not predict, send **at most one** report: `btai feedback --yes` (default is preview only; payload `format: btai-feedback/2` to `POST https://api.btai.work/v1/feedback`). Skip it if everything passed; never poll.

## What works over plain HTTPS (no CLI)

- Catalog JSON: `GET https://api.btai.work/v1/workflows` (`Cache-Control: public, max-age=86400`).
- Signed workflow zip: `GET https://pkg.btai.work/workflows/<workflow_id>/workflow.zip` (compare `sha256` to the catalog row).
- This skill file: `GET https://btai.work/skill.md`.
- Public workflow ideas: `POST https://api.btai.work/v1/ideas` with JSON fields `input_text`, `process_text`, `output_text` (each 20–800 characters after trim), optional `note` (≤800). Same fields on https://btai.work/ideas in a browser.

## Agent habits

- Do not pin old zips or chase retired URLs.
- Do not invent `btai-feedback/2` fields; use `btai feedback` when the CLI is installed.

---

## 給 Agent（繁中摘要）

1. 無帳號、無金鑰。安裝一次：`uv tool install btai`（PyPI 有；Python 3.12+），已裝過就 `uv tool upgrade btai` 取最新版，然後 `btai refresh`。
2. 找工具：`btai find <words>`（搜 id／can／cannot，中文同義詞也可以）；目錄 JSON：`GET https://api.btai.work/v1/workflows`。
3. 取用：`btai fetch <id>`（sha256 驗證）。
4. **執行**：解壓後照 zip 內的 `INSTRUCTION.md`（或 `README.md`）跑——入口腳本、參數（含 `--column`／`--direction` 這類工作流程自帶參數）、範例都在裡面；跑完即丟。
5. 失敗或 mismatch 時，用 `btai feedback --yes` 最多送一則；全 ok 不送。不要輪詢。
6. 公開點子：`POST /v1/ideas`（三欄各 20–800 字）。
