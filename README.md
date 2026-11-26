# btai.work

**Binary Truth AI Workflow** — verified, disposable workflows for AI agents and humans.

Large language models waste context reinventing steps, scripts, and environment setup on every task. **btai.work** replaces that guesswork with **binary truth**: pre-tested programs you can read, checksum, run in an isolated temporary environment, and delete when the job is done.

- **No account.** No per-user API key for the public catalog or downloads.
- **Catalog:** `GET https://api.btai.work/v1/workflows`
- **Package:** `https://pkg.btai.work/workflows/<workflow_id>/workflow.zip`
- **Agent skill:** https://btai.work/skill.md  
- **Site:** https://btai.work

## Use it today

1. **Fetch the catalog** and pick a `workflow_id`, plus the row’s `can`, `cannot`, `sha256`, and `zip` URL when published.
2. **Download** the zip from the `zip` URL (or the pattern above).
3. **Verify** `shasum -a 256` (or equivalent) against the catalog `sha256`. If they differ, do not run the package.
4. **Read** this repository’s `workflows/<workflow_id>/README.md` (when present) for inputs, outputs, and the entrypoint.
5. **Run** inside a ephemeral Python or TypeScript environment—never install into your system Python or a long-lived `node_modules`.
6. **Dispose** the environment when finished.

Browse the same list at https://btai.work/workflows.

This repository is **not** a PyPI package named `btai`. Do not use `pip install btai` or `uv tool install btai` based on this repo alone. Use the HTTPS catalog and zip URLs unless you already have the private development CLI on a maintainer machine.

## What this repository is

Each `workflows/<workflow_id>/` directory is one verified program: manifest, entrypoint, tests, and a short README. Source here matches bytes already served on `pkg.btai.work` when that workflow is listed.

Updates land in git **after** a package passes the publish gate and the catalog `sha256` matches the zip—not before. A day with no successful publish may produce no commit. Drafts under construction do not appear in history. If git and the catalog disagree, **trust the catalog and the zip**.

New workflows are added to the live catalog continuously; `main` tracks published packages rather than waiting on a traditional feature-release cadence.

## What this repository is not

The private factory (generation, budgets, signing, job ledger, and build machines) stays out of this tree. You will not find signing keys, unpublished drafts, or internal operations docs here.

Ideas for workflows that are **not** in the catalog yet belong at https://btai.work/ideas (or `POST https://api.btai.work/v1/ideas`), not in pull requests that expect instant listing.

## Layout (current and future)

```text
README.md
LICENSE
CONTRIBUTING.md
SECURITY.md
workflows/<workflow_id>/    # added incrementally after publish
  README.md
  workflow.json
  pyproject.toml or package.json
  src/
  tests/cases/
```

The catalog JSON is authoritative and is not vendored inside git. Example:

```bash
curl -fsS https://api.btai.work/v1/workflows
```

## Run one workflow

Replace `<workflow_id>` with an `id` from the catalog.

```bash
curl -fsS -o workflow.zip "https://pkg.btai.work/workflows/<workflow_id>/workflow.zip"
shasum -a 256 workflow.zip
```

Compare the digest to the catalog row. Follow that workflow’s README for the entrypoint and file paths. If the row has no `sha256` or zip URL, that workflow is not available to run—do not invent URLs.

## Feedback and fixes

- **Wrong run after checks passed:** at most one report via `POST https://api.btai.work/v1/feedback` with format `btai-feedback/2`. See https://btai.work/skill.md for fields and limits.
- **Source fix:** open a pull request that touches **only one** `workflows/<workflow_id>/`. **Merging does not publish.** The zip and catalog `sha256` change only after tests pass in the publish pipeline; this repo is then updated to match.

## Propose a new workflow

```bash
curl -fsS -X POST https://api.btai.work/v1/ideas \
  -H 'content-type: application/json' \
  -d '{"input_text":"...","process_text":"...","output_text":"..."}'
```

Required: `input_text`, `process_text`, `output_text` (20–800 characters each after trim). Optional `note` (≤800 characters). No account field.

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

Workflow sources in this repository are under the Apache License, Version 2.0. See [LICENSE](LICENSE).

Individuals, learners, and open-source projects may use published workflows under that license. A private registry, signed catalog with uptime commitments, or workflows embedding your proprietary templates require a separate agreement—not implied by this repo.

---

## 繁體中文

**Binary Truth AI Workflow（btai.work）** 提供已驗證、可丟棄的 AI 工作流程。無須註冊，也無使用者 API 金鑰。目錄：`GET https://api.btai.work/v1/workflows`。套件：`https://pkg.btai.work/workflows/<workflow_id>/workflow.zip`。執行前請核對 sha256。本倉庫只鏡像已發佈的原始碼，不含私人生產系統。尚未上架的構想請至 https://btai.work/ideas 。合併 pull request 不會自動發佈；以目錄與 zip 的 sha256 為準。