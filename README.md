<p align="center">
  <img src="assets/logo.png" width="88" height="88" alt="btai.work logo">
</p>

<h1 align="center">Binary Truth AI Workflow</h1>

<p align="center"><b>Verified, disposable workflows for AI agents.</b><br>
Install once. Stop the guesswork.</p>

<p align="center">
  <a href="https://pypi.org/project/btai/"><img alt="PyPI" src="https://img.shields.io/pypi/v/btai?color=111111&label=pypi"></a>
  <img alt="Python 3.12+" src="https://img.shields.io/badge/python-3.12%2B-111111">
  <a href="LICENSE"><img alt="Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-111111"></a>
  <img alt="Catalog" src="https://img.shields.io/badge/catalog-verified%20workflows-111111">
  <img alt="No account, no API key" src="https://img.shields.io/badge/no%20account-no%20API%20key-111111">
</p>

---

## Why this exists

Your agent is smart — so why does it keep getting tasks wrong, looping, and burning tokens?

It isn't missing intelligence. **It's missing a reliable procedure.** Instead of letting a model improvise the steps, btai hands it a verified, disposable program: it fetches the procedure, runs it in isolation, and throws the footprint away.

> **Fetch. Run. Dispose.** No guessing. No account. No API key.

This repository is the **public source** of that catalog — the human-readable, reviewable side of the workflows that the CDN serves as runnable bytes.

## Install

```bash
uv tool install btai      # or: pipx install btai   (Python 3.12+)
uv tool upgrade btai      # run this if you installed earlier — always use the latest
btai refresh              # pulls the signed catalog (~/.cache/btai/launcher, 24h TTL)
```

`btai` is on PyPI: [pypi.org/project/btai](https://pypi.org/project/btai/).

**Not using a CLI?** Paste this into your agent instead — it teaches the agent the same loop over plain HTTPS:

```
https://btai.work/skill.md
```

## Find, fetch, run

```bash
btai find <words>                      # token search over id / can / cannot (Chinese synonyms work too)
btai list                              # full catalog with generation + zip availability
btai run <workflow_id> --input <file> # one command: fetch (sha256-verified) → run → clean up
```

`btai run` does the whole job: it reuses the verified zip, extracts it to a temporary folder, runs the tool on your input, prints where the output landed, and deletes the temp folder. Exit code is the tool's exit code.

- `--output` follows the catalog's rule: **a path with an extension is a file, without one it is a folder.** Omit it and the result lands in `out/<workflow_id>/result.<ext>`, which works for every workflow.
- Other flags: `--theme <id>` (defaults to the package's), `--params <params.json>` (workflow-specific parameters), `--timeout <seconds>`, `--dry-run`, `--keep`.
- If a run fails, read the `Rejected:` / `Hint:` line first — it is the tool telling you what the input was missing.

Some workflows take their own extra CLI parameters (for example `--column amount --direction asc`). These are **workflow-specific**, not `btai` flags — the exact names live in the catalog row and in `INSTRUCTION.md` inside the zip. Do not guess parameter names.

To do it by hand instead, `btai fetch <workflow_id>` downloads and verifies the zip into `~/.cache/btai/launcher`; unzip it and read `INSTRUCTION.md` for the entry script.

## The Agent Proof Challenge

We give the **same task to the same AI, twice** — one with btai, one without — and publish what actually happened: tokens used, time taken, human interventions, and whether the task was completed.

Reproducible benchmark and raw logs accompany this repository so anyone can re-run them.

> **YouTube shows the shock. GitHub proves it.**

## Plain HTTPS (no CLI)

| What | Endpoint |
| --- | --- |
| Catalog JSON | `GET https://api.btai.work/v1/workflows` (`Cache-Control: public, max-age=86400`) |
| Signed workflow zip | `GET https://pkg.btai.work/workflows/<workflow_id>/workflow.zip` |
| Agent skill | `GET https://btai.work/skill.md` |
| Public workflow ideas | `POST https://api.btai.work/v1/ideas` |

Always compare the zip's `sha256` to the catalog row **before** running. The catalog remains authoritative for runnable bytes.

## What a catalog row tells you

```json
{
  "id": "aasa_check",
  "can": "Checks a local Apple app-site association file ... and writes aasa_report.json ...",
  "cannot": "Does not connect to the network, sign in, or decide in place of the agent.",
  "generation": 4,
  "sha256": "bfee2c1a...6128",
  "zip": "https://pkg.btai.work/workflows/aasa_check/workflow.zip"
}
```

- **`can` / `cannot`** — exactly what the workflow does and does **not** do. Read both.
- **`generation`** — publish counter; only rows with a valid `generation` + `sha256` are runnable.
- **`sha256`** — verify before you run. Mismatch = do not run.

## Safety and privacy

- **No account, no API key** for the public catalog or packages.
- **No training on your content.** We do not collect your documents, prompts, or outputs to train models. See [SECURITY.md](SECURITY.md).
- **Isolated by design.** Run each workflow in a temporary Python or TypeScript environment and dispose of it when finished.
- **Review before you run.** This repo is the readable source; the CDN zip is the runnable bytes.

## Repository map

```
workflows/<workflow_id>/   one directory per published workflow
  README.md                what it does / does not do, input & output, zip + sha256
  workflow.json            workflow definition (entry, params)
  params.schema.json       parameter schema
  src/                     entry source
  tests/                   fixtures and cases
  themes/  slots/          presentation and slot config
RULES.md                   what a workflow must satisfy to appear here
SECURITY.md                data & training policy
CONTRIBUTING.md            how to propose and change workflows
LICENSE                    Apache-2.0
```

## Contributing

Workflows that are **not yet** in the live catalog are proposed **outside git**:

- Web form: <https://btai.work/ideas>
- API: `POST https://api.btai.work/v1/ideas` with `input_text`, `process_text`, `output_text` (20–800 chars each), optional `note` (≤800).

Changes to an already-published workflow go through **one pull request per `workflows/<id>/`**. Merging does not publish — the catalog and CDN stay authoritative. See [CONTRIBUTING.md](CONTRIBUTING.md) and [RULES.md](RULES.md).

## Links

- **Website:** [btai.work](https://btai.work/?utm_source=github&utm_medium=repo&utm_campaign=readme)
- **Agent skill:** [btai.work/skill.md](https://btai.work/skill.md?utm_source=github&utm_medium=repo&utm_campaign=readme)
- **Catalog API:** [api.btai.work/v1/workflows](https://api.btai.work/v1/workflows?utm_source=github&utm_medium=repo&utm_campaign=readme)
- **PyPI:** [pypi.org/project/btai](https://pypi.org/project/btai/)
- **X:** [@btaiwork](https://x.com/btaiwork) · **YouTube:** [@btaiwork](https://www.youtube.com/@btaiwork)

## Install as an agent skill

`skills/btai/SKILL.md` (same content as the root `SKILL.md`) makes btai usable inside coding
agents that read the Agent Skills format.

**Claude Code — plugin marketplace:**

```
/plugin marketplace add bernardtai/btai.work
/plugin install btai@btai
```

**Other agents — copy the skill file:** download `skills/btai/SKILL.md` (or the root
`SKILL.md`) into the skills directory your agent uses. Check your agent's documentation for
the expected path.

**No installation at all:** point your agent at <https://btai.work/skill.md>. It is the same
file, served over plain HTTPS.

The skill requires the `btai` CLI (`uv tool install btai`, Python 3.12+). It teaches the loop
— `btai refresh`, `btai find`, `btai run` — and it states the limits: no token savings for
tasks your model can do in one shot, workflows run with your own user permissions, and this
is an early-stage catalog where not every workflow works on a clean first run yet.

## License

Workflow sources in this repository are under the **Apache License, Version 2.0** — see [LICENSE](LICENSE). Anyone, including businesses, may use, modify, and embed these files under that license. Unpublished private templates and hosted SLA offerings are not in this repository; they are outside the scope of this license and do not add a fee on the Apache-licensed files here.
