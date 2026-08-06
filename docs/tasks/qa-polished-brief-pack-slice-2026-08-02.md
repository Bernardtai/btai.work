# QA-Polished Brief Pack — Official Launch slice (2026-08-02)

## Outcome

`official.qa-polished-brief-pack` published to Markets with `executable:true`, `featured_rank: 5`.

## Contract (verified)

| Field | Value |
|-------|--------|
| Target user | Writers needing QI checklist + polished brief doc |
| Outcome | Brief → QI checklist → DOCX pack |
| Inputs | draft brief text |
| Outputs | `draft-brief.md`, `qa-checklist.md`, `brief.docx` |
| Steps | writer → quality_inspector → document_assembler |
| Quote ceiling | 810 Credits ≈ USD 0.0097; hard_cap USD 0.05 |
| Safety/IP | user-owned text; facts vs assumptions; no live web-search claim |
| Rollback | Catalog `executable:false` |

## Runtime

Writer (Gemini/Runware), Quality Inspector (DeepSeek), Document Assembler (local DOCX) — all `runtime_ready`. QI is a distinct review step with observable checklist I/O (not the same LLM blob relabeled “polished”).

## Live sample

- Quote `0c7be23a-7c4b-49bc-8928-3a9fbf3fe7c1` / Task `d349b970-81b4-4231-9e6e-2fd7c5a256ae`
- Provider cost **USD 0.00023607**
- DOCX SHA-256 `aba2ec1a246f53a3401d2ba3b923ff6d9aab73d34ac9b56d8259a848a508aa94`
- Provenance: `design/official-crews/qa-polished-brief-pack/manifest.json`
- Web: `/crew-samples/qa-brief-*`

## QA / blind review

- Automated QA: PASS (OOXML, distinct draft/checklist, no provider leak, no fake metrics)
- Independent blind: avg **4.83**, min **4**, pass true

## Ledger

Batch total after this crew: **USD 1.424552** (remaining under USD 4.50 ≈ **3.075448**). No retry / model swap.

## Markets

Fifth executable Official Crew; i18n copy + poster/preview; no fake usage metrics.
