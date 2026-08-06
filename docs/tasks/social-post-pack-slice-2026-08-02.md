# Social Post Pack — vertical slice status (2026-08-02)

## Done

| Step | Status | Evidence |
|------|--------|----------|
| ADR staged publication | PASS | ADR-0011 supersedes ADR-0010 cardinality |
| Contract | PASS | `worker/src/catalog/social-post-contract.ts` + Markets contract |
| Runtime readiness | PASS | writer.mid + graphic_designer.junior `runtime_ready` |
| Quote ceiling | PASS | **12500 Credits ≈ USD 0.15**; hard_cap **USD 0.25**; samples=1 |
| Mock E2E | PASS | Quote→Task vitest + rollback SOURCE_NOT_EXECUTABLE |
| Live sample | PASS | Quote `00a58833-…` Task `d08d9cff-…`; provider **USD 0.10508197** |
| Automated quality | PASS | PNG headers after local JPEG→PNG; captions; no provider leak |
| Human quality | PASS | avg **4.8** / min 4 — `docs/tasks/social-post-pack-quality-2026-08-02.md` |
| Catalog publish | PASS | `executable:true`, featured_rank 4, Markets samples |

## Artifacts

- `design/official-crews/social-post-pack/{captions.md,post-1..3.png,manifest.json}`
- `apps/web/public/crew-samples/social-post-*`
- Ledger total **USD 1.244212** (strict &lt; 4.50)

## Rollback

Flip Catalog `executable:false` (draft→publish). Non-executable crews still cannot `createQuote`.
