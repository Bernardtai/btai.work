# 11 — Phase 1b：同職能替代建議 + Asia-safe writer

> **日期**：2026-08-04  
> **狀態**：已實作（本輪）  
> **依據**：`08` 政策、`10` 缺口提案、ADR-0015、ADR-0008  
> **目的**：關閉 Phase 1「deny only／無 asia writer」產品缺口；**不**恢復 Quote 後跨 logical silent swap

---

## 0. 一句話

`GEO_ROUTING_MODE=enforce` + `asia_primary`／unknown 時：Gemini writer／senior researcher 仍被擋；Planner／My Crew 現有 **`writer.mid.deepseek-v4-flash`（runtime_ready）**；validate／Quote deny 回 `WORKER_GEO_UNAVAILABLE` 時 **`details.suggested_worker_refs[]`**（同 capability class）。Lane B region-403 **仍不**跨模型。

---

## 1. 已交付

| 項目 | 內容 |
|------|------|
| Asia-safe writer | Catalog seed 新增 `writer.mid.deepseek-v4-flash`（Ms Quill／翎小姐；OR＋RW DeepSeek V4 Flash；`runtime_ready: true`；`edit_crew_pool`） |
| Pre-quote 建議 | `worker/src/geo/suggest.ts`：`capabilityClassOf`＝id 第一段；`suggestGeoReplacements`／`buildGeoUnavailableDetails` |
| 接線 | `resolveMyCrewStepsForExecution` → details；`CrewValidationError.details` → crews routes；`QuoteValidationError` → quotes routes |
| Planner | enforce 下 allowlist **含** DeepSeek writer、**不含** Gemini writer／senior |
| Lane B | **未改**；`LANE_B_REGION_FALLBACK_MODELS = []` 不變 |

### Error metadata（API `details`）

```json
{
  "step_index": 2,
  "denied_worker_id": "writer.mid.gemini-3.5-flash-lite",
  "denied_worker_ref": "wkr_…",
  "capability_class": "writer",
  "market_tier": "asia_primary",
  "country": "HK",
  "suggested_worker_ids": ["writer.mid.deepseek-v4-flash"],
  "suggested_worker_refs": ["wkr_…"],
  "requires_requote": true
}
```

- **code**：`WORKER_GEO_UNAVAILABLE`  
- Consumer 應以 **`suggested_worker_refs`** 改 Crew 後 **重新 Quote**（不可 silent swap）

---

## 2. 刻意未做／剩餘缺口

| 缺口 | 說明 |
|------|------|
| Official Crew Quote geo | 官方 recipe 仍硬綁 Gemini writer；`createQuote` official 分支**未**套 `evaluateWorkerGeoEligibility`（需 asia 變體 recipe 或 remount，超出本輪最小範圍） |
| Frontend i18n／Edit Crew UX | API 已附 suggestions；三語 toast／一鍵替換 UI 未做 |
| 自動改 Crew | **禁止**——僅建議 |
| Researcher senior 替代職級 | deny Gemini senior 時可建議 `researcher.junior.deepseek-v4-flash`（同 class）；非同 tier 保證 |

---

## 3. Smoke

```bash
cd /Users/bernard/Desktop/btai_v2

npx vitest run \
  worker/src/geo \
  worker/src/planner/worker-context.test.ts \
  worker/src/execute/execute.test.ts \
  worker/src/pricing/my-crew-quote.test.ts \
  worker/src/quotes/quotes.test.ts \
  worker/src/tasks/my-crew-quote-task.test.ts \
  worker/src/orchestration-integration.test.ts \
  worker/src/catalog/resolve-worker-ref.test.ts
```

重點：

1. enforce + HK／XX／null → Planner **有** `writer.mid.deepseek-v4-flash`、**無** Gemini writer  
2. My Crew 含 Gemini → `WORKER_GEO_UNAVAILABLE` + `suggested_worker_refs` 含 DeepSeek writer  
3. region-403 → **不**跨 logical DeepSeek／Kimi

---

## 4. 與 `10` 的關係

`10` §7 提案 1–2 **已落地**；提案 3（Official Quote geo）仍開。本檔為 Phase 1b 實作紀錄。
