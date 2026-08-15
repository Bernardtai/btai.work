# Grill 可建性（落地前）

**buildable: yes**

現況已有 SessionBrief V2、`missingBriefFields` → `buildMissingFieldGrill`（每回合一題）、choice allowlist、`confirmed` 僅 CTA／明示文案、LLM `confirmed` 丟棄、壞 JSON／錯 `brief_field` 退回 TS grill、附件 untrusted／I2I transform hint。編譯／官方 pick／assembler 已是 TypeScript。Grill 模型已是 `@cf/zai-org/glm-4.7-flash`。

**現在做：** 7 家族推斷＋條件槽（`research_kind`、`source_asset`）擴進 `missingBriefFields`／`applyChoiceToBrief`；無圖 enhance 先要圖；拒附檔 → capability_gap；`ready_to_build` = 槽滿 ∧ 編譯非 gap／非 `free_draft` ∧ 附件 ∧ `confirmed`；turn 思考 OFF＋`max_tokens` 384＋縮小 prompt。薄題序只做成家族槽序表（≤6）。

**已落地（2026-08-15）：** 語系穩定家族＋複雜度適配 — server token lock、`workerBudgetFor`、crop-only 單步 converter、研究 PDF 不得 text-ready。見 [language-stable-crew-sizing.md](./language-stable-crew-sizing.md) 與 [grill-crew-bilingual-stability.md](./grill-crew-bilingual-stability.md)。

**稍後：** Granite A/B、Admin republish、Prime Agent／R2、writer IR、WebSocket、OCR／TTS／3D worker。
