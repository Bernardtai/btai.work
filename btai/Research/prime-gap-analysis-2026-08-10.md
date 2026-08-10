# Prime Gap Analysis — btai.work vs Five Pillars + P0–P4 Roadmap

> Date: 2026-08-10 · Author: prime-agent (deep project research)
> Scope: map **what is implemented & wired in production** vs **what final-plan five pillars + smooth-crew-relaibility roadmap P0–P4 say should be enhanced**.
> Honesty labels used throughout: `IMPLEMENTED+WIRED` · `IN-CODE+FLAG-OFF` · `IN-CODE-NOT-WIRED` · `MISSING`.
> Every claim below was read from source (worker/src, apps/web, scripts, plan/). Anything I could not verify is marked `UNVERIFIED`.

---

## 0. How I verified (method)

- Read the 5 must-read docs in full (CONTEXT.md, final-plan-five-pillars-2026-08-10, roadmap-2026-08-08, production-acceptance-checklist-2026-08-07, progress-vertical-slice-2026-08-06) plus worker-catalog.json, worker-roster.md.
- Traced code across `worker/src/{chats,planner,attachments,geo,quotes,tasks,execute,generation,crew-lifecycle,providers,assistant-eval,ledger,billing,subscriptions}` and `apps/web/src/{components,pages}`.
- Ran the baseline checkers **live** (not assumed):
  - `npx tsx scripts/official-crew-lifecycle-check.mts` → `{ok:true, pass:12, fail:0}` (all 12 official crews PASS)
  - `npx tsx scripts/assistant-official-tools-eval.mts` → **9/9** cases pass (proposal, idea_video, photo, wallpaper, knowledge, doc_intelligence, mux, snow, no_match)
- Confirmed git/deploy reality via `git status` / `git log` (`e4f68d5` single commit, 53 porcelain entries, `btai/` untracked).
- I did **not** re-run the full BAE vitest (103-pass baseline is cited from the project's own production-acceptance doc) nor touch production.

---

## 1. Flag / env state (verified in `wrangler.jsonc`, dev **and** production env)

| Flag | Dev | Production | Effect |
|------|-----|-----------|--------|
| `ATTACHMENT_TO_MARKDOWN` | **off** | **off** | Workers AI toMarkdown enrich (OCR/vision seam) is **not enabled** in either env. |
| `GEO_ROUTING_MODE` | **shadow** | **shadow** | Geo policy is computed/telemetry-only; **`ctx.apply=false` → no worker is geo-blocked** in production. |
| `GENERATION_ORCHESTRATOR` | **off** | **off** | Durable generation Workflow is **off** → long media runs legacy path. |
| `SUBSCRIPTIONS_ENABLED` | **off** | **off** | Stripe/billing subscribe/UI gated off; legacy credit buckets path active. |
| `TASK_QUEUE_MODE` | inline | **cloudflare** | Production uses Cloudflare Queue consumer (worker/src/queue). |

**Consequence for the roadmap:** any enhncement whose value is gated behind `into-code-but-flag-off` (OCR enrich, geo enforce, durable long-media) is **not live** today. The *honesty* gates (attachment degraded → Grill, hard-mux fail-closed, NEEDS_REQUOTE) are **not** behind these flags and **are** active.

---

## 2. Baseline strengths (verified; don't rebuild)

- **Official crews** — lifecycle 12/12 PASS; `design/official-crews/*/manifest.json` provenance checked.
- **Assistant deterministic eval** — 9/9 (production-path regression; 8 crew intent + no_match; see gaps §3.3 for missing intents).
- **Grill = clarification only** — `brief.confirmed` is not elevated by Grill/choices; the only build-crew path is server `build_crew_cta` + ConfirmationReceipt (`worker/src/chats/{service.ts,build-crew-cta-authority.test.ts}`).
- **Attachment honesty fail-closed** — `needs_ocr`/`possible_scanned_or_image-only`/`image_content_not_understood` → forced Grill with `build_crew_cta:false` (`worker/src/attachments/brief.ts`, `service.ts` degraded branch).
- **Hard-dependency fail-closed** — `worker/src/crew-lifecycle/dependency-quote-gate.ts` blocks Quote for `official.short-video-mux` when `video_processor` health unknown/unhealthy; snow uses optional mux (defer).
- **Credits** — Quote→Reserve→Capture≤ceiling/Release ledger (`worker/src/ledger`, `pricing/hard-cap.ts`); Assistant Δ=0.
- **Task progress data** — server already exposes `progress_percent`, per-step `steps[] {pending|running|succeeded|failed|skipped}` + `progress_phase`, and `generation.user_phase` (`worker/src/tasks/service.ts`).

---

## 3. Pillar-by-pillar gaps

### Pillar 1 — OCR / user input

| Aspect | Status | Evidence (file:line) |
|--------|--------|----------------------|
| Born-digital DOCX/XLSX/txt/md extract | **IMPLEMENTED+WIRED** | `worker/src/attachments/local-parse.ts`, `worker/src/providers/document-extract.ts` |
| Fail-closed honesty (scanned/partial) | **IMPLEMENTED+WIRED** (contract) | `worker/src/attachments/brief.ts`, `service.ts` degraded branch |
| OCR / vision **production** | **MISSING** | `ATTACHMENT_TO_MARKDOWN=off`; no OR-vision escalate; no enrich KV cache |
| zh PDF local (CJK) | **BROKEN (silent strip)** | `document-extract.ts:extractPdf` regex `[^\x09-\x7e\u00a0-\u024f]` drops **all CJK** (一+) |
| Workers AI toMarkdown seam | **IN-CODE+FLAG-OFF** | `worker/src/attachments/to-markdown-adapter.ts` (`attachmentToMarkdownEnabled`) |

**Concrete gaps:**
1. **I-P0b zh PDF CJK strip (CONFIRMED BUG).** `extractPdf` strips every char above U+024F, so a zh-TW/zh-CN born-digital PDF yields empty/`no_extractable_text_streams` → falsely re-classed `possible_scanned_or_image_only_pdf`. This is a *silent wrong-understanding* worse than honest failure. No CJK fixture exists (`attachments.test.ts` has no zh doc).
2. **P0-B honesty-gate edge.** The degraded→Grill override only fires when `(!turnResult || turnResult.kind === 'no_match')` (`service.ts`). If the planner returns a **successful match with `build_crew_cta` while the attachment is degraded**, the gate does **not** override → the CTA can still emit. Should be hardened to *any* degraded attachment ⇒ no CTA unless explicitly covered.
3. **OCR production missing.** The seam is built but off; no page/char cap, no cache-by-hash, no platform-cost metering (all P1/P2 roadmap).

**Top fixable (P0):** #1 (I-P0b), #2 (P0-B hardening).

---

### Pillar 2 — Grill

| Aspect | Status | Evidence |
|--------|--------|----------|
| Grill = clarify only; no build-crew authority | **IMPLEMENTED+WIRED** | `build-crew-cta-authority.test.ts`, `chats.test.ts` |
| 0-question when clear | **IMPLEMENTED+WIRED** (contract) | `service.ts` force-Grill only when confidence<0.65 / no_match |
| Consumer safe projection wired to client | **IMPLEMENTED+WIRED** | `service.ts:L1004/L1026` → `apps/web/.../chatSessions.ts` `taskContract` |
| Short projection **visible near CTA** | **MISSING (UI)** | `ChatScreen.tsx` CTA renders only button; no objective/deliverable/limitation/assumption summary |
| `grill_turns_to_confirm` metric | **MISSING** | roadmap P2-A / appendix §E |
| task_contract completeness gate before build-crew | **IN-CODE-NOT-ENFORCED** | `consumer-task-contract.ts` exists; no pre-build completeness gate (P2-B) |

**Concrete gaps:** (1) P0-C UI short projection not rendered though the API projection (`ConsumerTaskContract`) reaches the client; (2) `UnderstandingConfirmationCard` exists but was removed from the CTA path (Round-8) and nothing replaced it with a short summary; (3) no completeness metric; (4) memory-hint filling not started (correct: deferred to P4).

---

### Pillar 3 — Plan crew

| Aspect | Status | Evidence |
|--------|--------|----------|
| Artifact handoff / MIME validation | **IMPLEMENTED+WIRED** | `execute/artifact-bus.ts`, lifecycle envelope |
| Official lifecycle 12/12 | **IMPLEMENTED+WIRED** | ran live |
| Assistant tools eval | **IMPLEMENTED+WIRED (path)** | 9/9 ran live |
| Eval intent coverage | **PARTIAL** — 8 intents only | `assistant-eval/cases.ts` lacks social-post / qa-brief / brand-visual / illustrated-pdf (P2-C) |
| Planner geo-eligible allowlist | **IN-CODE+FLAG-OFF** | `geo/*`; `GEO_ROUTING_MODE=shadow` ⇒ not applied |
| `optimize_for`/quality | **IN-CODE-NOT-ENFORCED** | captured in `task-contract/contract.ts`, no Crew difference (P2-D/E trust debt) |
| Provider fairness queue / max_concurrency | **MISSING** | no DO gate, no `max_concurrency`, no 429/503 counters (P0-I/P3-H) |

**Concrete gaps:** (1) eval 9≠12 — 4 missing intents; (2) geo allowlist dormant in production; (3) `optimize_for` accepted but no effect (silent trust debt); (4) capability-gap honesty (XLSX-primary, long-media/multi-shot) not productized (P2-B).

---

### Pillar 4 — Result verification

| Aspect | Status | Evidence |
|--------|--------|----------|
| L0 structural (MIME/magic/handoff) | **IMPLEMENTED+WIRED** | artifact-bus, magic checks |
| Launch Standard sample/rubric (publish) | **IMPLEMENTED+WIRED (publish-time)** | ADR-0011/0012, lifecycle |
| `quality_inspector` composable | **IN-CODE (optional)** | roster; `orchestration-workflow-fixes.test.ts` says validation-only |
| L1 contract check (must_include/acceptance auto) per task | **MISSING** | no finalize contract-QA path; `must_include` only in contract model |
| `artifact_quality_pass_rate` production dashboard | **MISSING** | roadmap V-Pn |
| Media smoke + 429/timeout **baseline table** | **MISSING** | sample scripts exist (`snow-e2e-smoke.mts`, `short-video-mux-sample.mts`, `photo-restyle-sample.mts`) but **no written P0-A acceptance table** |

**Concrete gaps:** (1) no enforced L1 contract QA before finalize (must_include/acceptance vs delivered artifacts); (2) no media latency/failure/Credits baseline (P0-A); (3) Chat result card (`P2-G`) minimal — typing/icon hints exist (`output-type.ts`) but no result card w/ open-Task entry point; (4) QA SKU as Quote option not built (P3).

---

### Pillar 5 — Credits + geo

| Aspect | Status | Evidence |
|--------|--------|----------|
| Ledger Quote→Reserve→Capture≤ceiling/Release | **IMPLEMENTED+WIRED** | ledger/, hard-cap.ts; D3 live per checklist |
| Assistant does not charge | **IMPLEMENTED+WIRED** | CONTEXT/B9 |
| Geo policy core (filter/suggest/remap/deny) | **IMPLEMENTED+WIRED (backend)** | `geo/{filter,suggest,remap,profile}.ts` |
| Geo **enforced** in production | **IN-CODE+FLAG-OFF** | `GEO_ROUTING_MODE=shadow` |
| Geo human copy (deny/remap) | **IMPLEMENTED+WIRED (API)** | `WORKER_GEO_UNAVAILABLE_MESSAGE`, `quotes/routes.ts` userMessage |
| Geo/deny + capacity Waiting **UX** surface | **PARTIAL/MISSING** | no specialist "waiting / not available in your region" state; no queue-capacity vocabulary (P1-F/G) |
| Rate card | **PROVISIONAL v0 seed** | GAP-28 2× recalculation **pending**; pricing/service.ts |
| Platform OCR/Assistant cost meter | **MISSING** | no per-turn planner/ocr cost dash (P2 GAP-28) |
| Fairness gate + ceiling retries | **MISSING** | P3-H/D not built |

**Concrete gaps:** (1) geo dormant in prod (shadow); (2) no capacity-vs-geo Waiting copy; (3) rate card not yet 2×-recalculated; (4) P0-I telemetry (429/503/POLL_TIMEOUT/TASK_WALL/MEDIA_STEP counters) **absent**; (5) subscriptions code exists but `SUBSCRIPTIONS_ENABLED=off`.

---

## 4. Explicit check of the "2-week focus" items (final-plan §6)

| Item | Roadmap ID | Status (code truth) | Notes |
|------|-----------|---------------------|-------|
| Attachment honesty gate | P0-B / I-P0a | **PARTIAL — core wired, one edge open** | Core degraded→Grill/no-CTA works; override does not fire when planner returns a successful CTA on a degraded attachment (`service.ts`). |
| zh PDF CJK | I-P0b | **BROKEN** | `document-extract.ts:extractPdf` strips all CJK; no fixture/tests. |
| CTA/Quote short projection | P0-C / G-P0 | **API wired, UI missing** | `ConsumerTaskContract` reaches client (`chatSessions.ts.taskContract`); `ChatScreen.tsx` CTA renders no summary. |
| Geo remap/deny human text | P0-D | **API copy exists, prod not enforced + no UI Waiting surface** | `GEO_ROUTING_MODE=shadow`; backend messages exist; specialist/capacity UI absent. |
| Hard-mux observability | P0-E | **Fail-closed gate wired; production metrics/logging of mux health = missing** | health probe + Quote gate exist; no surfaced prod metric/consumer "audio processing temporarily unavailable" text path. |
| Media smoke + 429/timeout baseline | P0-A / P0-I | **MISSING** | sample scripts exist; no written baseline table; no 429/503/POLL_TIMEOUT counters; no max_concurrency. |
| Progress k/N + specialist panel | P0-F/G/H | **PARTIAL (server data + a step list) / log missing** | server exposes `progress_percent`+`steps[]`; `WorkerRunSequence` renders per-step status + "step {n}"; no true `k/N`, no role-name focus panel, no transparent human step-log (P0-H). |

**Which items are gated behind flags:** OCR enrich (`ATTACHMENT_TO_MARKDOWN`), geo enforce (`GEO_ROUTING_MODE`), durable long-media (`GENERATION_ORCHESTRATOR`), subscriptions (`SUBSCRIPTIONS_ENABLED`). The honesty gates are NOT flag-gated.

---

## 5. Top fixable items (acceptance-ready)

Ranked by (trust-risk reduction × cheap-to-start), all P0 scope unless noted:

1. **I-P0b** zh PDF CJK honest fix + fixtures (Pillar 1) — see §3.1
2. **P0-B** harden degraded→no-CTA edge (Pillar 1/2)
3. **P0-C** render short projection near CTA (Pillar 2)
4. **P0-D** geo/capacity human copy + UI Waiting state (Pillar 5/3)
5. **P0-E** hard-mux prod observability + consumer-friendly error text (Pillar 3/4)
6. **P0-A/P0-I** media smoke baseline table + 429/timeout telemetry (Pillar 4/5)
7. **P0-F/G/H** surface server `k/N` + specialist panel + step log (Pillar 3)
8. **P2-C** add 4 missing eval intents (cheap, high regression value)
