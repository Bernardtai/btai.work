# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`CONTEXT.md`** at the repo root — MVP 範圍、術語表與已確立決策的單一真相來源
- **`docs/adr/`** — read ADRs that touch the area you're about to work in

## File structure

Single-context repo:

```
/
├── CONTEXT.md              ← MVP 範圍與術語（必讀）
├── docs/adr/               ← 架構決策記錄
├── docs/agents/            ← Agent 工作流程設定
└── plan/                   ← 實作階段計畫（對齊 CONTEXT.md）
```

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `CONTEXT.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal — either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-004（平台官方 Crew MVP）— but worth reopening because…_

## Pricing reference

Credit 費率與 Worker 標準價：權威為 **ADR-0008**（rate cards）+ `plan/worker-catalog.schema.md`；過渡文件 `docs/btai_work_credit_pricing_and_worker_rates.md` 衝突時以 ADR 為準。CONTEXT.md 與 ADR 記錄決策，不重複完整價目表。

Admin 營運台：權威為 **ADR-0009** + `plan/admin-panel.md`（`admin_users` password auth；Catalog draft→publish；UI zh-TW only）。
