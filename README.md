# Binary Truth AI Workflow

**Verified, disposable workflows for AI agents.** Each workflow is a deterministic job: the program does the work; your agent supplies content and runs the published entry — instead of guessing steps, burning tokens, and failing.

> **Install once. Stop the guesswork.**
>
> ```bash
> uv tool install btai      # or: pip install btai
> btai refresh
> ```
>
> Or paste `https://btai.work/skill.md` into your agent.

- **Website:** https://btai.work
- **Catalog:** `GET https://api.btai.work/v1/workflows`
- **Run package:** `https://pkg.btai.work/workflows/<workflow_id>/workflow.zip` — compare `sha256` to the catalog row before running. Run inside an isolated, temporary Python or TypeScript environment and dispose of it when finished.
- **No account, no per-user API key.** The public catalog and downloads are open and free.

## Why this exists

Your agent is smart — so why does it keep getting tasks wrong, looping, and burning tokens? It isn't missing intelligence. It's missing a **reliable procedure**. btai gives it one: a verified, disposable program the agent fetches and runs, instead of improvising steps.

## The Agent Proof Challenge

We give the same task to the same AI twice — one with btai, one without — and publish what happened: tokens used, time taken, human interventions, and whether the task was completed. The reproducible benchmark and raw logs live in this repository, so anyone can re-run them.

**YouTube shows the shock. GitHub proves it.**

## Evaluate a workflow

1. Open `workflows/<workflow_id>/` in this repository.
2. Read [RULES.md](RULES.md) and that workflow's `README.md`.
3. Read the program (`workflow.json`, entry source, tests).
4. Compare the tree with the catalog row (`can`, `cannot`, `sha256`, `zip`).

See [SECURITY.md](SECURITY.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Workflow sources in this repository are under the **Apache License, Version 2.0**. See [LICENSE](LICENSE).

Anyone—including businesses—may use, modify, and embed these files under that license. Unpublished private templates and hosted SLA offerings are not in this repository; they are outside the scope of this license and do not add a fee on the Apache-licensed files here.
