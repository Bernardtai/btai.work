# ADR-0011: Official Markets — staged publication via Launch Standard

- **Status:** Accepted
- **Date:** 2026-08-02
- **Supersedes:** [ADR-0010](0010-official-markets-three-crews.md)

## Context

ADR-0010 fixed Markets to exactly three executable official crews so research stubs could not leak into the consumer UI. That launch-safety goal remains correct, but a hard cardinality of three blocks shipping additional crews that have already passed the Official Crew Launch Standard (`docs/procedures/official-crew-launch-standard.md`).

`createQuote` correctly refuses `executable:false` sources. Markets projection correctly lists executable-only crews. Those protections must stay.

## Decision

1. **Staged publication (not fixed-N):** Markets lists every official crew that is `executable:true` **and** has passed the Official Crew Launch Standard gates (contract → runtime readiness → Quote ceiling → mock E2E → sample provenance → automated + human quality → catalog publish). There is no permanent “exactly three” product lock.
2. **Day-1 historical set** was snow + proposal + idea. **Historical Markets snapshot at ADR acceptance (catalog `2026-08-02-official-markets-v5`)** was five:
   - `official.structured-pdf-studio`
   - `official.idea-to-video-concept`
   - `official.social-post-pack`
   - `official.qa-polished-brief-pack`
   - `official.brand-visual-draft`
3. **Historical note — snow unpublished at ADR acceptance:** as of this ADR’s original decision text, live moderation FAIL left scaffold-only Markets media. Scaffold is **not** publishable (no grandfather). Stay `executable:false` until a live sample fully PASSes Launch Standard. *(See amendment below for later PASS.)*
4. **Research / candidate crews** stay `executable:false`, out of Markets, and **cannot** `createQuote` / consumer Run. Quote *math* helpers may exist for launch prep; wire Quote API remains executable-gated. Non-executable crews must not project public `/crew-samples/` assets.
5. **Emergency rollback:** flip Catalog `executable:false` (draft→publish). In-flight Tasks follow Release rules. Rollback does not require a new ADR.
6. Consumer marketing projection remains outcome-first: tri-locale copy, IO labels, featured rank, honest samples — never prompts, providers, model IDs, fake usage/ratings/popularity. Sample `url` / `poster_url` / `download_url` must pass the same `/crew-samples/` allowlist.
7. ADR-0010’s honesty rules on snow BGM / face-lock / DOCX-vs-PDF remain in force for any snow republish.

## Amendment — current state (2026-08-02, catalog v12)

> Does **not** rewrite the historical decision above. Records the live Markets set after staged Launch Standard publishes through Snow.

- **Catalog version:** `2026-08-02-official-markets-v12`
- **Markets `executable:true` count:** **12** (typed: `OFFICIAL_MARKETS_CREW_IDS` / `OFFICIAL_MARKETS_CREW_ORDER`)
- **`official.snow-scene-short`:** live PASS (aurora landscape sample + verified BGM; blind avg 4.8; featured_rank **12**). Prior moderation-fail photos remain historical evidence only — no scaffold grandfather.
- **No 13th official crew id** in catalog / research pool / domain — inventing one is forbidden.
- Tests must prove: Markets projection length = executable count (**12**); every executable crew has non-scaffold live PASS samples + `runtime_ready` workers; non-executable (if any) → `SOURCE_NOT_EXECUTABLE`.

## Consequences

- CONTEXT / Markets copy should say “official executable crews that passed Launch Standard,” not “exactly three forever,” and should track the **current** catalog version / count (see amendment), not freeze an intermediate v5 snapshot as product truth.
- Adding a crew requires full gate evidence + `executable:true` seed/publish — not a cardinality waiver and not scaffold grandfathering.
- Rollback remains Catalog `executable:false` (ADR decision §5) — do not treat intermediate “Markets = 5 / Snow unpublished” narrative as a permanent lock.
