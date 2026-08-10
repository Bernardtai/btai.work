# jcode task — Batch 2: P0-B attachment-honesty hardening + P0-A/P0-I media baseline & telemetry

Repo: /Users/bernard/Desktop/btai_v2 (Cloudflare Workers TS). Fix code + tests only. Do NOT commit, do NOT deploy, do NOT push, do NOT run wrangler. Run vitest to confirm green.

## Task 1 — P0-B: a degraded attachment must never emit a build-crew CTA (unless explicitly confirmed read)
### Background (verified)
In `worker/src/chats/service.ts` the "honest Grill when attachments are degraded" override currently only fires when
`(!turnResult || turnResult.kind === 'no_match')` (around lines 1404–1427). If the planner returns a SUCCESSFUL match that carries `build_crew_cta: true` while an owned attachment is degraded (`attachmentBrief.degraded_notice` truthy), the override does NOT run, so a CTA can still be emitted on content the model did not actually read. That is a silent wrong-understanding.

Read `worker/src/chats/service.ts` around lines 1380–1470 to see the exact flow and the `attachmentBrief` shape (fields like `degraded_notice`, and whatever indicates a scanned/image/needs_ocr/partial attachment). Read `worker/src/attachments/brief.ts` for how `degraded_notice` is set.

### Fix (minimal, do not refactor broadly)
- When an owned attachment is degraded (`attachmentBrief?.degraded_notice` truthy), the final turn must be an honest `need_clarification` Grill with `build_crew_cta:false` — regardless of what the planner returned (including a success match with a CTA), UNLESS that same turn already explicitly asks the user to read/confirm the degraded attachment content (in which case keep that clarification).
- Simplest correct approach: widen the override condition at ~line 1405 so it also applies when `turnResult.kind === 'ready_to_build'` (or whatever kind carries `build_crew_cta:true`) AND a degraded attachment is present. Keep the existing `attachmentDegradedGrillQuestion(attachmentBrief)` behavior and the `q` guard (only override if a grill question exists).
- Do NOT break: normal clear-request flow, non-degraded attachments, `no_match`/low-confidence handling, the `continue_anyway` option semantics (that option is user-explicit, keep it).

### Acceptance test
In `worker/src/chats/build-crew-cta-authority.test.ts` (or a nearby chats test) add a regression test:
- Planner returns a successful match that would emit `build_crew_cta:true` AND the session has a degraded attachment → final turn is `need_clarification` with `build_crew_cta:false`, and the Grill question mentions the degraded/attachment.
Run the full chats test file + the existing BAE regression set to green.

## Task 2 — P0-A/P0-I: media baseline script + provider failure telemetry (no DO gate)
### Background (verified)
There is NO provider-level telemetry and NO written media latency/failure/Credits baseline. Sample scripts exist: `scripts/snow-e2e-smoke.mts`, `scripts/short-video-mux-sample.mts`, `scripts/photo-restyle-sample.mts`. Provider clients: `worker/src/providers/runware.ts` (`createRunwareClient`), `worker/src/providers/openrouter.ts`. There is no existing provider metrics module — introduce a lightweight one.

### Deliverables
1. **Provider telemetry (lightweight, no PII, no external dep):**
   - Create `worker/src/telemetry/provider-events.ts` exporting a tiny helper, e.g. `emitProviderEvent(signal: string, detail: Record<string, unknown>)` that logs a structured, grep-able line, e.g. `console.info('[btai-telemetry]', JSON.stringify({ kind, provider, mart, signal, ts: Date.now(), ...detail }))` with NO user/model-provider-secret content. Provide a monotonic in-memory counter map too (`bumpCounter(kind)`), exported for tests.
   - In `worker/src/providers/runware.ts`: at the failure/HTTP-status points, emit an event for: HTTP 429, HTTP 5xx (503 especially), and any `POLL_TIMEOUT` (poll loop exhausted) and a `MEDIA_STEP` when a media dispatch happens. Also emit for `TASK_WALL`/step-wall where a task hits its wall/step timeout in `worker/src/execute/timeouts.ts` (if you can find that concept; if not, cover 429/5xx/poll-timeout/media-step in runware + 429/5xx in openrouter).
   - In `worker/src/providers/openrouter.ts`: emit for HTTP 429 and 5xx similarly.
   - Keep counters in-memory (env-scoped); do NOT build a durable dashboard. Do NOT add Cloudflare Workers Analytics Engine binding (out of scope, no binding exists).
2. **Media baseline script:** create `scripts/media-baseline.mts` that, when run with the right env/credits (it will NOT run automatically in CI), drives the three crews (`official.idea-to-video-concept`, `official.snow-scene-short` legacy, `official.photo-restyle-size-pack` legacy) and records a table (crew, latency, failure code, Credits, release-behavior) into `btai/Research/media-baseline-YYYYMMDD.md`. Since a live paid run needs staging Credits, the script MUST: (a) still be syntactically valid and importable/testable, (b) write a baseline table template with a header + placeholder rows when invoked in "dry-run/template" mode, (c) clearly guard actual execution behind an env flag / explicit `--run` so CI never triggers paid calls. Wire it into `package.json` scripts as `media:baseline`.
   - Write a short `btai/Research/media-baseline-P0A-P0I.md` documenting the 3-row acceptance template + how to run it (so the baseline can be filled in when staging credits are available). This is an explicit, honest placeholder — do NOT fabricate latency/failure numbers.
3. **Unit test** for the telemetry helper: a small `worker/src/telemetry/provider-events.test.ts` asserting counters increment and event string has no PII fields (assert it doesn't contain a fake secret that was passed).

### Acceptance
- `npx vitest run worker/src/chats/build-crew-cta-authority.test.ts worker/src/telemetry/provider-events.test.ts` → green.
- Full BAE regression set still green (see prior task list).
- No build/type errors introduced in the touched files (run `npx tsc --noEmit` and note only PRE-EXISTING @types/node noise, no NEW errors in your files).

## Rules
Minimal changes; don't refactor unrelated code. Run focused tests to green. Report: exact files changed, diff summary, vitest results. Do NOT commit/push/deploy.
