# jcode task — Batch 10: geo_remap_notice display + P1-F/G Waiting state

Repo: /Users/bernard/Desktop/btai_v2 (React web app in apps/web + worker). Fix UI + tests only. Do NOT commit/deploy/push. Run vitest (`env -u OPENROUTER_API_KEY npx vitest run <files>`) + `npm run build --prefix apps/web`.

## Goal (completes P1-A UX + P1-F/G)
1. **Show `geo_remap_notice` in the Quote/Execute UI** when auto-remap happened (back-end already sets `geo_remap_notice` on the QuoteRecord). Role-forward human copy ("used an equivalent role — price may change"), NO model/provider/key.
2. **Specialist Waiting state (P1-F/G)**: in the task/run worker list, distinguish a worker that is **geo-denied** ("this role is not available in your region") from one that is **capacity-queued** ("system busy — you are in a queue"). Use the existing trilingual copy (P0-D added `geo.remapAlternative/unavailableSuggest/capacityWaiting` i18n keys). No model/provider/key leak.

## Verified current state
- Back-end QuoteRecord now carries `geo_remap_notice?: Array<{...}>` (set in `worker/src/quotes/service.ts` when steps are auto-remapped). Frontend `Quote` type is in `apps/web/src/lib/api.ts` (~line 190). The Quote is created via `api.createQuote(...)` and displayed somewhere in the Execute/Chat flow — find where a Quote (with steps/worker list) is rendered to the user when they confirm a run (e.g. the Execute step, Chat crew-run quote card, or a Quote confirm panel). Search for `quote_id`, `quote.steps`, `createQuote` usage, or a quote preview in `apps/web/src/components/chat` / `apps/web/src/pages`.
- `apps/web/src/i18n.ts` already has a `geo` block (per locale) with `remapAlternative`, `unavailableSuggest`, `capacityWaiting`, `noVpnHint`, `requestNewQuote`.
- P0-D built geo-vs-capacity distinction into `apps/web/src/components/tasks/NeedsRequotePanel.tsx` (`classifyFailure` → 'geo'|'capacity'|'other' with trilingual COPY). Reuse that pattern.

## Implementation
### 1. geo_remap_notice frontend
- Add `geo_remap_notice?: Array<{ original_worker_ref: string; remapped_worker_ref: string; capability_class?: string }> | null` to the frontend `Quote` type in `apps/web/src/lib/api.ts`.
- In the Quote confirmation/display UI, when `quote.geo_remap_notice` is non-empty, render a compact Role-forward notice (e.g. a small muted line/banner): `t(locale,'geo.remapAlternative')` + append `t(locale,'geo.requestNewQuote')` if a re-quote path exists. Use `MIME_LABELS`/role names if easy, but keep it simple and safe. No model/provider/key anywhere. If the notice is absent, render nothing.
- If the Quote display is a big/enough component, make the notice a tiny presentational subcomponent (e.g. `GeoRemapNotice`) + a focused test.

### 2. P1-F/G specialist Waiting state
- In the task/run worker progress list (`apps/web/src/components/showcase/ChatWorkerSequence.tsx` — the specialist rows; status waiting|running|done|failed), add a **waiting sub-state** that can distinguish 'geo' vs 'capacity':
  - Add an optional `waitingReason?: 'geo' | 'capacity' | null` to the worker row data (or a small map). Where the task/session already knows a failure/error code (`WORKER_GEO_UNAVAILABLE`/`NEEDS_REQUOTE` → geo; `RATE_LIMIT`/`CAPACITY_WAITING`/`QUEUED` → capacity), pass it through.
  - When a waiting/running worker has `waitingReason === 'geo'`, render `t(locale,'geo.unavailableSuggest')` (or `geo.remapAlternative` for remapped) as its status line. When `waitingReason === 'capacity'`, render `t(locale,'geo.capacityWaiting')`. Otherwise keep current status label.
  - Keep Role-forward. Do not show "use VPN" anywhere for geo (the P0-D `noVpnHint` is only for explicit geo-denial screens, not the waiting list).
- If plumbing the server code to the row is non-trivial, create a pure helper `apps/web/src/lib/waitingCopy.ts` (or extend an existing tags/status file) mapping `waitingReason` → i18n label, test that pure helper, and wire it where the data is available. Avoid over-reach: if the worker row data doesn't yet carry the code, wire it at the point where the task failure/status is known (TaskPage / ChatScreen worker build) — prefer a minimal, safe path.

### 3. Tests
- `geo_remap_notice`: unit test the presentational component (SSR-markup) — renders notice when notice present, nothing when absent, no model/provider/key leak.
- Waiting copy helper: test that 'geo' → geo copy, 'capacity' → capacity copy, null → fallback; no leak.
- i18n: assert `geo.remapAlternative/unavailableSuggest/capacityWaiting/requestNewQuote` exist in all 3 locales (grep/assert).
- Run: `env -u OPENROUTER_API_KEY npx vitest run apps/web/src/components/chat apps/web/src/components/run apps/web/src/components/showcase apps/web/src/lib apps/web/src/components/tasks apps/web/src/pages` green + `npm run build --prefix apps/web`.

## Rules
Role-forward; no model/provider/key; reuse P0-D geo i18n; minimal; do not touch GEO_ROUTING_MODE flag; do not commit/push/deploy. Report changed files + vitest results.