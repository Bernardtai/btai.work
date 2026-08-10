# jcode task — P0-D: geo deny/remap + capacity Waiting human copy (trilingual, Role-forward)

Repo: /Users/bernard/Desktop/btai_v2 (Cloudflare Worker + React web). Fix code + copy + tests only. Do NOT commit/deploy/push. Run vitest (use `env -u OPENROUTER_API_KEY npx vitest run <files>`).

## Goal (roadmap P0-D / $‑P0, pillars 3 & 5)
Make geo denial/remap and capacity-waiting read as HUMAN, Role-forward copy in all 3 locales (en/zh-TW/zh-CN) — NOT cryptic, and NEVER leaking model/provider/key. Distinguish two cases clearly:
  1. **Remap / alternative role** — "same role, price may change" (e.g. 改用同等角色，價格可能變 / 改用同等角色，价格可能变 / use an equivalent role, price may change).
  2. **Unavailable / denied** — "this role is not available in your region + suggestion" (此區暫不可用，建議… / 此区暂不可用，建议…).
  3. **Capacity waiting** — "system busy / queued" vocabulary that does NOT imply "switch model or use VPN" (系统繁忙/排队 / 系統繁忙/排隊).

Do NOT change geo POLICY behavior (the geo `13`/remap/enforce logic itself stays as-is — Owner §F auto-vs-suggest is UNRESOLVED; only copy/observability changes). Do NOT touch `GEO_ROUTING_MODE` flag (stays `shadow`).

## Verified current state
- Worker copy lives in `worker/src/geo/filter.ts` (lines ~202–209):
  - `WORKER_GEO_UNAVAILABLE_MESSAGE = 'This role is not available in your region. Edit the Crew or request a new Quote.'`
  - `REGION_BLOCKED_NEEDS_REQUOTE_MESSAGE = 'Provider blocked this role in your region. Same-model bindings are exhausted — please request a new Quote (no silent model swap).'`
  - codes: `WORKER_GEO_UNAVAILABLE_CODE = 'WORKER_GEO_UNAVAILABLE'`, `NEEDS_REQUOTE_CODE = 'NEEDS_REQUOTE'`.
- `worker/src/quotes/routes.ts` maps these codes to `error.userMessage` (lines ~59–65, 85–91).
- Frontend i18n: `apps/web/src/i18n.ts` `chat` block per locale. There is a `NeedsRequotePanel` at `apps/web/src/components/tasks/NeedsRequotePanel.tsx` that renders recovery based on `error_code`/`needs_requote`/`failure_kind`. Chat recovery exists too.

## Implementation
### A. Worker copy (English, clearer, Role-forward) — keep codes stable
In `worker/src/geo/filter.ts`, improve the two messages to be clearer and Role-forward (no provider/model jargon is present, but make it human):
- `WORKER_GEO_UNAVAILABLE_MESSAGE` → keep meaning, phrase like: `'This role is not available in your region. You can use an equivalent role (the price may change) or request a new Quote.'`
- `REGION_BLOCKED_NEEDS_REQUOTE_MESSAGE` → `'The original provider cannot fulfill this role in your region. Please request a new Quote for updated pricing — we never silently switch the underlying model.'`
Keep the exported codes EXACTLY unchanged (tests depend on them). Do not change the geo policy logic.

### B. Frontend trilingual copy (primary)
Add i18n keys in the appropriate block (choose a sensible namespace, e.g. `geo.*` or reuse the existing error/quote block) for en/zh-TW/zh-CN:
- `geo.remapAlternative`: 'Using an equivalent role — price may change' / '改用同等角色，價格可能變' / '改用同等角色，价格可能变'
- `geo.unavailableSuggest`: 'This role is not available in your region' / '此角色在您的區域暫不可用' / '此角色在您的区域暂不可用'
- `geo.requestNewQuote`: 'Request a new Quote' / '重新報價' / '重新报价'
- `geo.capacityWaiting`: 'System is busy — you are in a queue' / '系統繁忙，您已加入排隊' / '系统繁忙，您已加入排队'
- `geo.noVpnHint`: 'Please do not use a VPN or relay to bypass region rules' / '請勿使用 VPN 或代理繞過地區限制' / '请勿使用 VPN 或代理绕过地区限制' (used only where appropriate)
Add any labels needed by `NeedsRequotePanel`/chat recovery to render the geo vs capacity distinction.

### C. Wire the distinction in the frontend
- In `apps/web/src/components/tasks/NeedsRequotePanel.tsx` (and chat recovery where geo appears), when the failure/error is a geo/region case (`error_code === 'WORKER_GEO_UNAVAILABLE'` or `'REGION_BLOCKED_NEEDS_REQUOTE'` / failure_kind related), show the localized `geo.unavailableSuggest` + `geo.remapAlternative` + a `Request a new Quote` action; do NOT show capacity wording. When it's a capacity/queue case (429/timeout/queued), show `geo.capacityWaiting`. Keep everything Role-forward (no model/provider/key). If a case is ambiguous, prefer the deny/remap copy over implying VPN is needed.
- Keep existing behavior for non-geo non-capacity NEEDS_REQUOTE (other reasons unchanged).

### D. Tests
- Add/update unit tests:
  - Worker: a test asserting the geo messages are Role-forward (don't contain 'openrouter'/'runware'/'model'/'api key') and codes unchanged. Look at existing geo tests (`worker/src/geo/*.test.ts`) and extend lightly.
  - Frontend: add a small test for the new i18n keys existing in all 3 locales (grep/assert), and if `NeedsRequotePanel` has a test, add a case that geo copy shows for a geo error_code and capacity copy for a capacity/failure code — again assert no model/provider/key leaked. Use the SSR-markup pattern used elsewhere in this repo if adding component tests.
- Run: `env -u OPENROUTER_API_KEY npx vitest run worker/src/geo worker/src/quotes apps/web/src/components/tasks` to green. Also run the app build (`npm run build --prefix apps/web` should pass).

## Rules
Copy + minor wiring only; NO geo policy/flag changes; NO model/key leak anywhere. Do not commit/push/deploy. Report changed files + vitest results.