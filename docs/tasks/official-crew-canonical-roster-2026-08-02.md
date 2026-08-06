# Official Crew Canonical Roster (2026-08-02)

> Typed source: `worker/src/catalog/official-crew-roster.ts`  
> Evidence-only — **do not invent** crews to hit an aspirational count.

| Metric | Value |
|--------|-------|
| Catalog official IDs | **12** |
| Research pool | **10** |
| Markets `executable:true` | **12** |
| Catalog version | `2026-08-02-official-markets-v12` |
| Aspirational target | 13 |
| 13th crew exists? | **No** — blocker: no domain/catalog id |

## Roster

| ID | Research pool | executable | Status | Quality |
|----|---------------|------------|--------|---------|
| `official.structured-pdf-studio` | yes | true | live_executable | CONDITIONAL |
| `official.idea-to-video-concept` | yes | true | live_executable | CONDITIONAL |
| `official.social-post-pack` | yes | true | live_executable | CONDITIONAL |
| `official.qa-polished-brief-pack` | yes | true | live_executable | CONDITIONAL |
| `official.brand-visual-draft` | yes | true | live_executable | CONDITIONAL |
| `official.snow-scene-short` | yes | true | live_executable | PASS (aurora infra-fixed; featured_rank 12) |
| `official.structured-illustrated-pdf` | yes | true | live_executable | CONDITIONAL |
| `official.photo-restyle-size-pack` | yes | true | live_executable | CONDITIONAL |
| `official.mobile-wallpaper-outpaint` | yes | true | live_executable | CONDITIONAL |
| `official.research-brief` | yes | true | live_executable | PASS |
| `official.document-intelligence` | no | true | live_executable | PASS |
| `official.short-video-mux` | no | true | live_executable | PASS |

**Thirteenth crew blocker:** neither `plan/worker-catalog.json` nor the research pool defines a 13th official id. Shipping a fabricated crew would violate Launch Standard.
