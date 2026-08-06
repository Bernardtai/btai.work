# Plan note — Assistant workflow fixes (`chat_05a16fe63c434e94`)

> **Status**: review follow-ups + recovery UI transport complete (2026-08-01) — **not committed**  
> **Catalog**: `2026-08-01-assistant-orchestration-v2`（local D1 via `ensureCatalogBootstrapped`）

## Checklist

| # | Item | Status |
|---|------|--------|
| 1 | Live local catalog v2 (QA rename, assembler embed copy, io_contract) | ✅ |
| 2 | Illustrated w/o designer → capability gap（不靜默降級） | ✅ |
| 3 | Research goal → researcher before writer | ✅ |
| 4 | KV health read/write + half-open + planning filter | ✅ |
| 5 | `replan_remaining` + `replacement_worker_ref` swap | ✅ |
| 6 | Opaque refs + sanitize consumer errors | ✅ |
| 7 | Cost ranking via rate-card（unknown ≠ cheaper） | ✅ |
| 8 | existingCrewId still `normalizeConfirmedBrief` | ✅ |
| 9 | Prompt constants in `step-context`; `DeterministicDraftOptions` | ✅ |
| 10 | CONTEXT.md / plan/CONTEXT.md planner fallback + illustrated PDF | ✅ |
| 11 | Web recovery UI posts opaque `replacement_worker_ref` + role-forward cost | ✅ |
| 12 | Local :8787 single worker + `/v1/health` 200（未動 Vite 5173） | ✅ |

## Remaining (genuine)

1. Day-1 generative T2I 仍以 Seedream junior 為主；swap 候補含其他 runtime_ready 靜圖 worker（如影像延伸員）— UI 只顯示 role／成本。
2. 瀏覽器端 E2E（真實登入點擊）未跑；已有 UI payload → harness smoke + component tests。
