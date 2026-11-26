# Binary Truth AI Workflow

**Binary Truth AI Workflow** replaces guesswork with verified, disposable programs for AI agents and humans. Each workflow is a deterministic job: the program does the work; the agent supplies content and runs the published entry. No account and no per-user API key are required for the public catalog or downloads.

- **Website:** https://btai.work — the GitHub repository “website” field points here. This repo does **not** contain the website source.
- **Catalog:** `GET https://api.btai.work/v1/workflows`
- **Run package:** `https://pkg.btai.work/workflows/<workflow_id>/workflow.zip` — compare `sha256` to the catalog row before running. Run inside an isolated temporary Python or TypeScript environment and dispose of it when finished.

This repository is **not** a PyPI package named `btai`. Do not use `pip install btai` or `uv tool install btai`; `btai` is not published on PyPI.

## Evaluate a workflow

1. Open `workflows/<workflow_id>/` in this repository.
2. Read [RULES.md](RULES.md) and that workflow’s `README.md`.
3. Read the program (`workflow.json`, entry source, tests).
4. Compare the tree with the catalog row (`can`, `cannot`, `sha256`, `zip`).

See [SECURITY.md](SECURITY.md) and [RULES.md](RULES.md).

## License

Workflow sources in this repository are under the **Apache License, Version 2.0**. See [LICENSE](LICENSE).

Anyone—including businesses—may use, modify, and embed these files under that license. Unpublished private templates and hosted SLA offerings are not in this repository; they are outside the scope of this license and do not add a fee on the Apache-licensed files here.
