# Prime Enhancement Plan — prioritized, testable fix list (five pillars × roadmap P0)

> Date: 2026-08-10 · Author: prime-agent · Status: **plan only — no code, no deploy, no commit**.
> Each item: Pillar · Roadmap ID · Files to touch · Acceptance test · Risk. Ordered by trust-risk × effort-to-start.
> Alignment: final-plan-five-pillars-2026-08-10.md **and** roadmap-smooth-crew-reliability-2026-08-08.md P0.

---

## Flyover: which P0 items are code-true today

| P0 item | Truth now | Effort | Trust-risk if skipped |
|---------|-----------|--------|-----------------------|
| P0-B attachment honesty | Core wired; 1 edge open | S | High (silent mis-understand → wrong Crew/deliver) |
| I-P0b zh PDF CJK | Silent strip bug | S | High (silent wrong-understanding) |
| P0-C short projection | API wired; UI missing | S–M | Med (user doesn't see what will be made) |
| P0-D geo/capacity human text | API copy exists; UI Waiting missing | M | Med (geo denied reads as "broken") |
| P0-E hard-mux observability | fail-closed wired; no prod metric | S–M | Med (mux outage feels like whole site down) |
| P0-A/P0-I media smoke + 429/timeout baseline | MISSING | M | High (no fairness/data basis for P3-H) |
| P0-F/G/H progress k/N + specialist + log | server data + step list; no k/N/log | M | Med (multi-step looks stuck) |

**Legend:** S≈<0.5 d, M≈0.5–2 d. All estimates are planning-only.

---

## P0 fix list (ordered)

### 1. I-P0b — zh PDF CJK honest extract (Pillar 1)
- **Roadmap ID:** I-P0b (final-plan §6 #2) ; P0-B adjacent.
- **Files:** `worker/src/providers/document-extract.ts` (`extractPdf` char-class + identity/hex-string handling), `worker/src/attachments/*.test.ts`, add fixture `design/` or `worker/src/test/fixtures/zh-born-digital.pdf` (a small cmap'd zh PDF) + a scanned-zh PDF.
- **Acceptance test:** (a) zh-TW & zh-CN born-digital PDF fixture yields readable CJK text (non-empty paragraphs) OR honest `partial` pulled with limitation "CJK text may be lossy", **never** `possible_scanned_or_image_only_pdf` for a text-PDF; (b) existing non-CJK tests still pass; (c) no silent empty full_text.
- **Risk:** PDF cmap/identity-encoding depth could balloon; constrain to literal+hex strings with an honest fallback when glyphs can't map (do not attempt full PDF rendering).

### 2. P0-B hardening — degraded attachment ⇒ never CTA (Pillar 1/2)
- **Roadmap ID:** P0-B / I-P0a.
- **Files:** `worker/src/chats/service.ts` (degraded override currently only when `!turnResult || kind==='no_match'`); `worker/src/chats/build-crew-cta-authority.test.ts`.
- **Acceptance test:** build-crew CTA is **never** emitted when any owned attachment is `partial`/`needs_ocr`/`image_content_not_understood` unless the degraded content is explicitly confirmed read. Add a test: planner returns a `build_crew_cta=true` match **and** attachment degraded → final turn is `need_clarification` with `build_crew_cta:false`.
- **Risk:** over-tightening could block legit CTA when the degradation is irrelevant to the actual ask — scope to attachments referenced in the delivered account.

### 3. P0-C — CTA/Quote short projection (Pillar 2)
- **Roadmap ID:** P0-C / G-P0.
- **Files:** `apps/web/src/components/chat/ChatScreen.tsx` (render compact objective / deliverables / limitations / assumptions from `session.taskContract` already wired), `crewRunHelpers.ts`, i18n keys, a mock test (`buildCrewCtaVisibility` or new `CtaProjection.test`).
- **Acceptance test:** when `taskContract` present and CTA shown, a 3–6 line Role-forward summary (objective, deliverable MIME, limitations, assumptions — no model/provider IDs) renders under the CTA; Playwright mock green; no `UnderstandingConfirmationCard` reintroduction.
- **Risk:** regression to the removed full confirmation card — keep it visibly a *short projection* (P0-C intent), not a ConfirmationReceipt gate.

### 4. P0-D — geo/remap/deny + capacity Waiting UI (Pillar 5/3)
- **Roadmap ID:** P0-D / $‑P0 ; P1-F/P1-G groundwork.
- **Files:** `worker/src/quotes/routes.ts` (already has userMessage) → add typed, Role-forward geo/deny vs capacity codes; `apps/web/src/components/tasks/NeedsRequotePanel.tsx` + specialist/step UI to render "this role is not available in your region" vs "system busy / queued"; i18n keys; `e2e` or mock test for deny-under-HK copy.
- **Acceptance test:** an HK/unknown or deny case surfaces human copy ("改用同等角色，價格可能變" / "此區暫不可用 + 建議") with **no model ID/provider key**; capacity-busy wording never implies "switch model / use VPN".
- **Risk:** Owner (§F) auto-remap vs suggest-only is unresolved — do **copy/observability only**, do not change policy behavior.

### 5. P0-E — hard-mux production observability + consumer error text (Pillar 3/4)
- **Roadmap ID:** P0-E ; ADR-0012 mux health.
- **Files:** `worker/src/crew-lifecycle/dependency-quote-gate.ts` + `capability-adapters.ts` (already probe) → emit a `console.info`/structured metric on healthy/unhealthy; `worker/src/quotes/service.ts` userMessage "音訊處理暫時不可用"; wire i18n; a unit test asserting unhealthy ⇒ `DEPENDENCY_UNHEALTHY` + human message.
- **Acceptance test:** hard-mux unhealthy in prod env produces a structured log/metric and Quote fails closed with a user-understandable reason; snow optional-defer unchanged (test in `lifecycle-structural.test.ts`).
- **Risk:** keep snow deferred (not hard) semantics intact.

### 6. P0-A/P0-I — media smoke + 429/timeout baseline + telemetry (Pillar 4/5)
- **Roadmap ID:** P0-A / P0-I / V-P0 ; fairness precondition.
- **Files:** script `scripts/media-baseline.mts` driving `official.idea-to-video-concept`, `official.snow-scene-short` (legacy), `official.photo-restyle-size-pack` (flag-off legacy); record latency/failure-code/Credits; add counters in `worker/src/providers/runware.ts`/`openrouter.ts` for `429|503|POLL_TIMEOUT|TASK_WALL|MEDIA_STEP`; optional staging `max_concurrency` var.
- **Acceptance test:** write a 3-row table (crew, latency, failure code, Credits, release-behavior) into a doc; counters emit structured events with no PII; **no** DO gate yet (that is P3-H).
- **Risk:** running paid smokes needs staging Credits budget; do not expand ADR-0013 allowlist to force success.

### 7. P0-F/G/H — surface k/N + specialist panel + human step log (Pillar 3; Kimi steal S1/S2/S3)
- **Roadmap ID:** P0-F/G/H.
- **Files:** `apps/web/src/components/run/WorkerRunSequence.tsx` (extend to show `k/N` from `task.progress_percent`/`steps[]`), `apps/web/src/pages/TaskPage.tsx`, add focused-step human labels (map `progress_phase`→i18n phrase, e.g. 組裝文件/產生圖像/處理音訊); `chat`/`Task` panels.
- **Acceptance test:** a multi-step task in `running` shows honest `k/N` (or equivalent status strip) and per-step role-forward status labels; focus-refresh updates; no model ID leak; no WebSocket added (respects no-WS MVP decision).
- **Risk:** don't rebuild Kimi "Computer" — only the step/status visualization.

### 8. P2-C — add 4 missing official eval intents (cheap win) (Pillar 3)
- **Roadmap ID:** P2-C.
- **Files:** `worker/src/assistant-eval/cases.ts` add `social-post-pack`, `qa-polished-brief-pack`, `brand-visual-draft`, `structured-illustrated-pdf` fixtures + expected crew mapping; run `npm run assistant:official-tools-eval`.
- **Acceptance test:** each new official intent passes (or explicit written exemption + honest no_match); regression stays 100%.
- **Risk:** low; do not invent a 13th official crew.

---

## Execution order (recommended)

**Week-1 (P0, trust-first, no policy changes):**
1. I-P0b (zh PDF CJK) — silent-wrong-understanding is the worst class.
2. P0-B hardening (degraded ⇒ no CTA edge).
3. P0-A/P0-I baseline script + 429/timeout counters (needed for every later judgement).
4. P0-C short projection UI.

**Week-2 (P0 observability/UX + cheap regression):**
5. P0-E hard-mux observability + consumer error text.
6. P0-D geo/capacity human copy + Waiting UI (copy only; §F unchanged).
7. P0-F/G/H k/N + specialist + step log.
8. P2-C eval intents (small, lands any time).

**What jcode will do first (recommended assignment):** start with **I-P0b** and **P0-B** because both cut the highest-trust-risk failures and are small; follow with **P0-A/P0-I** to establish the media/failure baseline that unblocks P3 fairness work later. Each lands as a small PR on a feature branch with the lifecycle (12/12) + eval (9/9) + focused vitest green, per deliverable-B discipline. No deploy / no commit until the branch is clean and the tag flow (deliverable B) is followed.

## Explicit non-goals this sprint (from final-plan §7 / roadmap §9)
- No Ovis OCR VPS · no Adaptive/selector enforce · no CF/Kimi Computer exec · no CrewAI/Dify/Kimi-PARL runtime · no ADR-0013 allowlist expansion · no 13th official crew · no silent cross-model recovery · no VPN/US bypass · no multi-key rate-limit evasion · no unbounded retries / no Capture-before-queue · no production DO gate yet.
