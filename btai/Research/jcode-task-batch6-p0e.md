# jcode task — P0-E: hard-mux production observability + consumer-friendly error copy

Repo: /Users/bernard/Desktop/btai_v2 (Cloudflare Worker TS + React). Fix code + copy + tests only. Do NOT commit/deploy/push. Run vitest (`env -u OPENROUTER_API_KEY npx vitest run <files>`).

## Goal (roadmap P0-E, ADR-0012 mux health, pillars 3/4)
When a hard media dependency (video/audio processor, e.g. `official.short-video-mux`) is unhealthy/unknown, (1) emit a structured production-observable signal, and (2) surface a USER-UNDERSTANDABLE, trilingual, Role-forward error ("audio/processing temporarily unavailable") instead of "the whole site is broken". Keep the fail-closed Quote gate behavior exactly as-is; snow optional-mux defer semantics unchanged.

## Verified current state
- `worker/src/crew-lifecycle/dependency-quote-gate.ts`:
  - `HARD_VIDEO_PROCESSOR_CREW_IDS = new Set(['official.short-video-mux'])`
  - `evaluateDependencyQuoteGate` returns `{ ok:false, code:'DEPENDENCY_UNHEALTHY', reason }` when hard crew health missing/unbound/unhealthy (fail closed). Codes/reasons: 'capability_health_missing', 'dependency_unbound', etc.
  - `resolveLiveVideoProcessorHealth` (around line 110–142) probes health; on unbound/probe-failure sets `dependency_healthy:false` with `notes`. It does NOT currently emit a structured log/metric.
- `worker/src/quotes/routes.ts` lines ~59–65 map `error.message === 'DEPENDENCY_UNHEALTHY'` to userMessage `'A required processing dependency is unavailable. Try again later or choose another Crew.'` (English only, generic).
- `worker/src/crew-lifecycle/dependency-quote-gate.test.ts` exists (tests fail-closed).
- i18n: `apps/web/src/i18n.ts` (per-locale object; a `geo` block was recently added—do not disturb it).

## Implementation
### A. Production observability (structured, no PII)
In `dependency-quote-gate.ts`, at the points where health is resolved (unbound / probe-failure → unhealthy, and healthy), emit a structured, grep-able log line WITHOUT PII/secrets, e.g. `console.info('[btai-dependency]', JSON.stringify({ crew:'official.short-video-mux', healthy: boolean, reason?: string, ts: Date.now() }))`. Do NOT log the HTTP health URL if it contains secrets/keys. Keep it tiny — one or two emit points (unhealthy path is most important; healthy optional).
- If there is already a shared telemetry helper (`worker/src/telemetry/provider-events.ts` from a prior batch: `emitProviderEvent({...})`), reuse it for consistency, emitting `kind:'HARD_DEPENDENCY'`, `signal`, `provider`, `mart`. Otherwise use the console.info pattern above. Match the project's existing style.

### B. Consumer-friendly, trilingual error copy
- In `worker/src/quotes/routes.ts`, change the `DEPENDENCY_UNHEALTHY` userMessage to a clearer, user-friendly line AND return a typed code/flag the frontend can localize. Concretely:
  - Keep the stable code `DEPENDENCY_UNHEALTHY`.
  - Set the English userMessage to something like: `'Audio processing is temporarily unavailable. Your Credits are untouched — try again shortly or choose another Crew.'` (Role-forward, no model/provider, no "video_processor" jargon). Keep Credits-fail-closed honesty (nothing was charged).
- Frontend: add i18n keys for en/zh-TW/zh-CN (namespace of your choice, e.g. `chat.dependencyUnavailable` or `quote.dependencyUnavailable`): en 'Audio processing is temporarily unavailable — your Credits are untouched. Try again or choose another Crew.' / zh-TW '音訊／影片處理暫時不可用，您的 Credits 未動用。請稍後再試或選擇其他 Crew。' / zh-CN '音频/视频处理暂时不可用，您的 Credits 未动用。请稍后再试或选择其他 Crew。'
  - Wire it: wherever `DEPENDENCY_UNHEALTHY` surfaces in the UI, render the localized copy instead of raw English. Search for where the quotes/chats error `userMessage` is displayed (could be in `apps/web/src/components/chat` or `tasks/NeedsRequotePanel.tsx` recovery, or the Execute/Quote error path). If the frontend already shows `userMessage` from the API, at minimum ensure a localized override keyed by the code is used when available. Keep it minimal and Role-forward. If wiring is ambiguous, prefer: map `DEPENDENCY_UNHEALTHY` (and mux/audio-failure codes) in the Quote/Execute error display to the new i18n copy.

### C. Tests
- Extend `worker/src/crew-lifecycle/dependency-quote-gate.test.ts` (or a sibling) to assert: an unhealthy/missing hard-dependency resolves to `{ ok:false, code:'DEPENDENCY_UNHEALTHY', ... }` AND that the emitted observability line (capture console.info if feasible, or assert reason/code) is produced with no secret in it. If capturing console is awkward, assert the fail-closed + reason only, and add a separate small assertion that the user-facing message in quotes/routes for DEPENDENCY_UNHEALTHY is Role-forward (no 'runware'/'openai'/'model'/'api key', mentions Credits untouched).
- Frontend: if you add `quote.dependencyUnavailable`, assert the key exists in all 3 locales (simple test or grep-assert). If you wire the localized display, add/extend a component test asserting the localized copy shows for a `DEPENDENCY_UNHEALTHY` code and does not leak a model/provider. Use SSR-markup test pattern.
- Run: `env -u OPENROUTER_API_KEY npx vitest run worker/src/crew-lifecycle worker/src/quotes apps/web/src/components/tasks apps/web/src/components/chat` green + `npm run build --prefix apps/web` passes.

## Rules
Keep fail-closed + snow optional-defer semantics. No secret leak. Role-forward. Do NOT touch `GEO_ROUTING_MODE`/`ATTACHMENT_TO_MARKDOWN`/`GENERATION_ORCHESTRATOR` flags. Do not commit/push/deploy. Report changed files + vitest results.