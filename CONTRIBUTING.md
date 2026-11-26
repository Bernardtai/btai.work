# Contributing

Thank you for helping improve **btai.work** (Binary Truth AI Workflow).

## New workflow ideas

Workflows that are **not** in the live catalog yet should be proposed outside of git:

- Web form: https://btai.work/ideas  
- API: `POST https://api.btai.work/v1/ideas` with JSON fields `input_text`, `process_text`, `output_text` (each 20–800 characters after trimming) and optional `note` (≤800 characters).

Ideas are not pull requests and do not enter the catalog by themselves.

## Changes to an already published workflow

1. Open **one** pull request that changes **only** a single `workflows/<workflow_id>/` directory.
2. Describe what changed in the workflow README and keep tests with the workflow.
3. Maintainers re-run that workflow’s tests in isolation and republish the zip on `pkg.btai.work`.
4. The catalog `sha256` updates only after publish succeeds.
5. This repository is updated to match the published bytes.

**Merging a pull request here does not publish.** If GitHub `main` and the catalog disagree, trust the catalog and the zip.

## What we do not accept

- Factory code, signing material, internal ledgers, or unpublished drafts.
- Pull requests that touch multiple `workflows/<id>/` directories in one change (except trivial repo-wide docs).
- Secrets, live credentials, or private user data in issues or PRs.

## Questions

Use GitHub issues for documentation and clarity about published workflows. Security-sensitive reports go to [SECURITY.md](SECURITY.md).