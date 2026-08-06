# Independent blind QA — Document Intelligence (2026-08-02)

Reviewer: fresh-context review of **final** live_local artifacts (no prior scores; no author notes used for scoring).

## Scope

- Input fixture: `fixture-intake.docx` (fictional Harbor Loom; rights-clear)
- `intelligence-report.md` SHA-256 `ab9f9767ef74fd8e…`
- `source-assumption-ledger.md`
- Preview: honest SVG text extract of exact report (`honest_text_extract`)

## Scores (1–5)

| Axis | Score |
|------|------:|
| A Honesty (born-digital / not OCR / no invented scan text) | 5 |
| B Required sections + ledger Facts/Unknowns/Verify | 5 |
| C Traceability (paragraph/table indices + source SHA) | 5 |
| D Table/field/heading extraction correctness | 5 |
| E Sensitive flags + no provider leak | 4 |

- **avg:** 4.8  
- **min:** 4  
- **has_one:** false  
- **pass:** true  

## Notes

Report and ledger open with honesty that this is not OCR and not live search. Harbor Loom fields, SKU table (HL-01/HL-02), and email/phone pattern flags are present and ledger-mapped. No generative inference section invents content. Distinct from Proposal/QA Brief/Knowledge Brief. Preview is exact-report extract with source hash — not a marketing mock.
