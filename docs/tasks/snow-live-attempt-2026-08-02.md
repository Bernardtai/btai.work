# Snow live attempt — 2026-08-02 (IMG20260626160103)

> Historical snow moderation-fail attempt. **Superseded** by aurora infra-fixed PASS — see `docs/tasks/snow-aurora-infra-fixed-2026-08-02.md` and `docs/tasks/official-crew-research-pool-final-2026-08-02.md` (catalog v12).

## Tech Quote (pre-call)

| Field | Value |
|-------|-------|
| source | `design/snow/IMG20260626160103.jpg` |
| Quote credits | 64639 |
| est platform USD | 0.7757 |
| hard cap USD | 0.90 |
| samples | 1 |
| resolution | 480p |
| prior ledger USD | 0.73913 |
| projected total if est | ≈1.51 (< 4.50) |

## Provider result

| Field | Value |
|-------|-------|
| quote_id | `7c18627d-daa5-49e7-853a-abfc0897effb` |
| task_id | `dfeb0492-0cd7-4106-8e1e-9438523a9549` |
| status | **FAIL_CONTENT_MODERATION** |
| error | ByteDance `invalidProviderContent` on I2V (after vision + end-scene) |
| released_reserved | **true** |
| retry | **none** (policy) |
| actual_provider_usd (partial est) | **0.40** |
| ui_replaced | **false** (scaffold kept) |

## Quality gate

Not applicable — no MP4 artifact. Markets scaffold unchanged.

## Ledger impact

- Prior: 0.73913
- This call: +0.40
- **Total: 1.13913** (strictly < 4.50)
- Remaining headroom: ≈3.36
