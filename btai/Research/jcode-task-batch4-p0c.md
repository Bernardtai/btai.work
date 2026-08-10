# jcode task — P0-C: CTA short projection UI (Role-forward)

Repo: /Users/bernard/Desktop/btai_v2 (React web app in apps/web). Fix UI + tests only. Do NOT commit/deploy/push. Run vitest (use `env -u OPENROUTER_API_KEY npx vitest run <files>`).

## Goal (roadmap P0-C / G-P0, pillar 2)
When the Assistant shows a "build crew" CTA (`build_crew_cta`), render a COMPACT, Role-forward short projection of what will be produced — objective, deliverable type, key limitations/assumptions — RIGHT NEXT TO / BELOW the CTA. Do NOT reintroduce the old full `UnderstandingConfirmationCard`. Do NOT show model IDs, provider names, or raw internals. Keep it visibly a short projection, not a ConfirmationReceipt gate.

## Context (verified)
- The CTA is rendered in `apps/web/src/components/chat/ChatScreen.tsx`, around lines 1298–1344: when `result.kind === 'no_match' && result.build_crew_cta` and `shouldShowBuildCrewCta(...)`, it returns a block with `<p class="ref-type-muted">{t(locale,'chat.buildCrewReady')}</p>` + a `PixelButton` (data-testid="build-crew-cta").
- The projection DATA already reaches the client as `ConsumerTaskContract` on the chat session. Type is in `apps/web/src/lib/api.ts` lines 418–458. Fields of interest (all Role-forward, no model IDs):
  - `objective.value` (string) — the goal
  - `deliverables[]` — each `{ mime, purpose, required }` — e.g. mime `docx`/`mp4`/`png`
  - `assumptions[]` (string[]) — assumptions made
  - `must_include[]` and `must_avoid[]` — `{ value, confirmation }`
  - `acceptance[]` — `{ value, confirmation }`
  - `preferences` — `{ quality_tier, optimize_for }`
- The session `taskContract` is stored on the chat session object from `apps/web/src/components/chat/chatSessions.ts` (field `session.taskContract?: ConsumerTaskContract | null`). Look at how `ChatScreen.tsx` obtains the current session / `taskContract`. There is existing `ConsumerTaskContract` prop passing in `chatSessions.ts` (`applyDetail` sets `taskContract: detail.task_contract`).

## Implementation
1. In `ChatScreen.tsx`, inside the existing CTA block (before the PixelButton, or just below the `buildCrewReady` text), render a COMPACT projection component when a `taskContract` is available for the current session.
2. Create a small presentational component, e.g. `apps/web/src/components/chat/CrewCtaProjection.tsx`, that takes `contract: ConsumerTaskContract` (or `null`) and renders a few short lines:
   - Objective (t(locale,'chat.projectionObjective') label + value, truncate to ~120 chars)
   - Deliverable: map mime → friendly label (reuse existing i18n key if one exists for mime names; otherwise add `chat.deliverableMime.*` or a helper). Show 1–3 deliverable purposes.
   - Limitations / assumptions: show up to 2 assumption strings, and if `must_avoid` is non-empty show up to 2 "avoid" items.
   - Show a `confirmation_status` hint ONLY if unconfirmed (e.g. "Some details may need confirmation" in Role-forward terms) — do NOT recreate a full card.
   - NO model/provider IDs anywhere. If `contract` is null/undefined, render nothing (keep current CTA without projection).
3. i18n: add keys in the `chat` block for en/zh-TW/zh-CN: `projectionObjective` ('Objective'/'目標'/'目标'), `projectionDeliverable` ('Deliverable'/'交付物'/'交付物'), `projectionAssumptions` ('Assumptions'/'假設'/'假设'), `projectionAvoid` ('Avoid'/'避免'/'避免'), `projectionUnconfirmed` ('Some details may need your confirmation'/'部分細節可能需要您確認'/'部分细节可能需要您确认'). Place near existing `buildCrewReady`/`buildCrewCta` keys.
4. Styling: keep it minimal — a compact muted block with small spacing, reusing existing `ref-type-muted` / `text-sm` / `text-xs` utilities. Do not redesign the chat bubbles. Do not touch the CTA button itself.

## Tests
- Add a focused test `apps/web/src/components/chat/CrewCtaProjection.test.tsx` (use `renderToStaticMarkup` + mocked `useLocale` like the existing `ChatSessionsList.test.tsx` pattern, since this project uses SSR-style markup tests):
  a) renders objective + deliverable + assumptions when a full contract is passed,
  b) does NOT render model/provider ids — pass a contract that includes a fake model id in an unrelated field and assert the output does not contain it,
  c) renders nothing when `contract` is null,
  d) shows the unconfirmed hint when `confirmation_status === 'unconfirmed'` and omits it when 'confirmed'.
- Also check whether `ChatScreen`/CTA has an existing test file to add a case that the projection renders when the contract is present. If it's heavy to unit-test ChatScreen, keep the projection component test authoritative.
- Run: `env -u OPENROUTER_API_KEY npx vitest run apps/web/src/components/chat` green.

## Rules
Minimal, Role-forward, no full confirmation card, no model/provider leak. Do not commit/push/deploy. Report changed files + vitest results.