# Honest Knowledge Brief — Launch slice (2026-08-02) — PASS

## Outcome

`official.research-brief` is **`executable:true`** (featured_rank **9**, catalog `2026-08-02-official-markets-v9`). Product name remains **Honest Knowledge Brief** — UI must not claim live/cited research.

## Contract (verified)

| Field | Value |
|-------|--------|
| Target user | Creators needing structured knowledge briefs without claiming live search |
| Outcome | Honest knowledge brief + source/assumption ledger (text inference — NOT live web search) |
| Inputs | Repo-provided source pack only (`source-pack.md`) |
| Outputs | `source-assumption-ledger.md`, `brief.md` |
| Steps | `researcher.junior.deepseek-v4-flash` → `writer.mid.gemini-3.5-flash-lite` |
| Quote ceiling | 1000 Credits ≈ USD 0.012; hard_cap USD 0.05 |
| Web search | **None** — text modality only |
| Safety/IP | Honesty banner; no fake URLs/citations; claims map to input or inference/assumption/unknown |

## Live sample (this slice)

| Field | Value |
|-------|--------|
| Quote | `0e1b5ef0-40bc-4afe-912b-c10a1e0421dc` |
| Task | `6d868e73-28d5-40c8-b2be-2558366ad9c6` |
| Provider cost | **USD 0.0003715** |
| brief.md SHA-256 | `bfa297503d9ce536…` |
| Preview | `honest_text_extract` SHA `fddc092cc2bc85cc…` |
| Automated QA | PASS (15/15) |
| Local fix | Deterministic claim-labeling in Details (no provider retry) |
| Blind QA | avg **4.8** / min **4** — `blind-qa.md` |

## Prior FAIL (archived in history)

Writer omitted honesty banner (`KNOWLEDGE_BRIEF_MISSING_HONESTY`). `ensureHonestyBanner()` added; this slice is a **new** Quote→Task after the fix — not a silent retry of the FAIL run.

## Cost

Ledger total **USD 1.654127** (remaining ≈ **2.845873**)

## Markets

Executable Official Crews **9**.
