# prime-agent research brief — btai.work project gap analysis

## Context (self-contained)
- Repo: /Users/bernard/Desktop/btai_v2 (Cloudflare Workers AI media creation platform "btai.work")
- git origin: Bernardtai/btai.work.git, branch main. NOTE: only 1 initial commit; many uncommitted working-tree changes.
- Production: LIVE at https://api.btai.work (v1.0.0, environment=production, task_queue_mode=cloudflare) and https://btai.work (200).
- Obsidian vault (this project's memory/SSOT): /Users/bernard/Desktop/btai_v2/btai/

## Must-read docs first (read these before code)
1. /Users/bernard/Desktop/btai_v2/CONTEXT.md  (MVP scope single source of truth)
2. /Users/bernard/Desktop/btai_v2/btai/final-plan-five-pillars-2026-08-10.md  (ENHANCEMENT SSOT — 5 pillars: OCR/input, Grill, Plan crew, Result verification, Credits+geo)
3. /Users/bernard/Desktop/btai_v2/plan/enhncement/bounded-assistant-evolution/roadmap-smooth-crew-reliability-2026-08-08.md  (P0-P4 execution map)
4. /Users/bernard/Desktop/btai_v2/plan/enhncement/bounded-assistant-evolution/production-acceptance-checklist-2026-08-07.md
5. /Users/bernard/Desktop/btai_v2/plan/enhncement/bounded-assistant-evolution/progress-vertical-slice-2026-08-06.md
6. /Users/bernard/Desktop/btai_v2/plan/worker-catalog.json + plan/worker-roster.md (worker/catalog)
7. /Users/bernard/Desktop/btai_v2/AGENTS.md

## Code layout to inspect
- worker/src/ (Hono Cloudflare Worker): chats/, planner/, quotes/, tasks/, wallet/, ledger/, geo/, crew-lifecycle/, generation/, attachments/, subscribers/, billing/
- apps/web (React), apps/admin, apps/desktop
- scripts/ (official-crew-lifecycle-check.mts, assistant-official-tools-eval.mts)

## Known current baseline (already verified by Hermes; treat as ground truth)
- `npx tsx scripts/official-crew-lifecycle-check.mts` → all 12 official crews PASS
- `npx tsx scripts/assistant-official-tools-eval.mts` → 9/9 pass
- BAE §items regression vitest → 103 passed
- Production health: {"ok":true,"version":"1.0.0","environment":"production"}

## Your 3 deliverables (write to these files)
A. /Users/bernard/Desktop/btai_v2/btai/Research/prime-gap-analysis-2026-08-10.md
   - Map what IS implemented in code today vs what final-plan pillars + roadmap P0-P4 say should be enhanced.
   - For each of the 5 pillars (OCR/input, Grill, Plan crew, Verify, Credits+geo), report: current strength/evidence, concrete gaps (file-level), and the top fixable items with acceptance criteria.
   - Explicitly check the "2-week focus" items from final-plan §6: P0-B attachment honesty gate, I-P0b zh PDF CJK, P0-C CTA/Quote short projection, P0-D geo remap/deny human text, P0-E hard-mux observability, P0-A/P0-I media smoke + 429/timeout baseline, P0-F/G/H progress k/N + specialist panel.
   - Check flag state in wrangler.jsonc: ATTACHMENT_TO_MARKDOWN=off, GEO_ROUTING_MODE=shadow, GENERATION_ORCHESTRATOR=off — note which roadmap items are gated behind flags.

B. /Users/bernard/Desktop/btai_v2/btai/Research/prime-deploy-vs-state-2026-08-10.md
   - How versioning works today: app-version.ts APP_VERSION string, package.json version, wrangler.jsonc env.production.
   - Current git/deploy reality: 1 commit, uncommitted changes, untracked btai/ vault. Recommend a safe versioning + deployment discipline (branch strategy, version bump flow, how to ship to production via `npm run deploy` / `wrangler deploy --env production`).
   - Whether btai/ vault should be committed to git (recommend .gitignore for .obsidian/workspace.json but track notes).

C. /Users/bernard/Desktop/btai_v2/btai/Research/prime-enhancement-plan-2026-08-10.md
   - A prioritized, testable fix list aligned to five-pillars AND roadmap P0, each item: Pillar, Roadmap ID, files to touch, acceptance test, risk.
   - End with recommended execution order (which to fix & test first, what jcode will do).

## Rules
- Be honest: distinguish "implemented & wired in production" vs "in code but flag-off" vs "missing".
- Verify facts by reading code/files; do NOT invent. If you cannot verify something, mark it UNVERIFIED.
- Prefer English or zh-TW; keep it structured and concise.
- Do not modify production, do not deploy, do not commit. Research + write 3 report files only.
