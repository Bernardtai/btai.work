# btai.work — Agent 指引

本 repo 的 AI agent 與工程技能請先閱讀根目錄 **`CONTEXT.md`**（MVP 範圍單一真相來源），再查閱 `docs/adr/` 與 `plan/`。

## Agent skills

### Issue tracker

Issues live as local markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: root `CONTEXT.md` + `docs/adr/`. See `docs/agents/domain.md`.

### Official Crew lifecycle

New / changed official Crews: ADR-0011 + ADR-0012 + `docs/procedures/official-crew-launch-standard.md` + `docs/agents/official-crew-dev-checklist.md`. Code: `worker/src/crew-lifecycle/`. Checker: `npx tsx scripts/official-crew-lifecycle-check.mts`. Assistant eval: `npx tsx scripts/assistant-official-tools-eval.mts`.

### Durable generation (long media)

ADR-0013 **pilot only** (`official.photo-restyle-size-pack`). Plan + runbook under `docs/tasks/`. Code: `worker/src/generation/`. Flag `GENERATION_ORCHESTRATOR` (default off → legacy) + `GENERATION_WORKFLOW`. Do **not** wrap `executeTask`/`submitAndPoll*` inside Workflow; do **not** expand `DURABLE_GENERATION_CREW_IDS` without a finished per-stage pilot.

### UI / design skills

Project skills in `.cursor/skills/`. Auto-discovered when working on `apps/web` UI. Read `plan/design-reference.md` and issue 16 for REQ-UI-01–05 context.

| Skill | Use when |
|-------|----------|
| `btai-design-tokens` | `tokens.css`, theming, colors, typography, spacing; fixing hardcoded hex |
| `btai-high-contrast-card` | Cards, panels, quote blocks, carousel slides |
| `btai-pill-button` | Exploratory CTAs (Create Video, browse) — capsule `#fe803e` |
| `btai-pixel-button` | Confirmatory actions (開始製作, 下載, 加值 Credits) |
| `btai-app-shell` | AppLayout, PublicLayout, nav, auth guard, REQ-UI-01–05 |
| `btai-section-patterns` | SectionHeader, FeaturedCarousel, ContentGrid, CrewCard |
