---
name: btai
description: Install the btai CLI from PyPI once (uv tool install btai), then search a public catalog of verified AI workflows and run one with a single command — btai run <workflow_id> --input <file>. Signed zips (sha256-verified), no account, no API key.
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

Some workflows accept their own extra CLI parameters (for example `--column amount --direction asc` for column-sort style tools). These are **workflow-specific**, not `btai` flags — the exact names and values are documented in the workflow's catalog row (`can` / `cannot`) and in `INSTRUCTION.md` inside the zip. Do not guess parameter names.

## Fetch and RUN a workflow

```bash
btai fetch <workflow_id>                            # downloads + verifies sha256, stores under ~/.cache/btai/launcher
btai run <workflow_id> --input <your-file>         # one command: fetch → run → clean up
```

`btai run` does the whole job: it reuses the verified zip, extracts it to a temporary folder, runs the tool on your input, prints where the output landed, and deletes the temp folder. Exit code is the tool's exit code.

- `--output` follows the catalog's rule: **a path with an extension is a file, without one it is a folder.** Omit it and the result lands in `out/<workflow_id>/result.<ext>`, which works for every workflow.
- Other flags: `--theme <id>` (defaults to the package's), `--params <params.json>` (workflow-specific parameters), `--timeout <seconds>`, `--dry-run`, `--keep`.
- Workflow-specific parameters go in `--params params.json`; `btai run` puts them next to a staged copy of your input.
- If a run fails, read the `Rejected:` / `Hint:` line first — it is the tool telling you what the input was missing. Then send **at most one** report: `btai feedback --yes` (default is preview only; payload `format: btai-feedback/2` to `POST https://api.btai.work/v1/feedback`). Skip it if everything passed; never poll.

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
4. **執行**：`btai run <id> --input <檔案>` —— 一條命令完成取用、執行、清理。`--output` 有副檔名＝檔案、無副檔名＝資料夾；省略則落在 `out/<id>/result.<ext>`。工作流程自帶的參數（例如 `--column`／`--direction`）用 `--params params.json` 帶入。
5. 失敗或 mismatch 時，用 `btai feedback --yes` 最多送一則；全 ok 不送。不要輪詢。
6. 公開點子：`POST /v1/ideas`（三欄各 20–800 字）。
