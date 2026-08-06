# 12 — Crew geo remap + per-worker geo profiles（實作／HK 測試報告）

> **日期**：2026-08-04  
> **範圍**：code + vitest（HK mocks）；**不** commit；**不**改 `13-*`  
> **政策**：`asia_default_capability_closed`（`08`／ADR-0015）；Lane B `LANE_B_REGION_FALLBACK_MODELS = []` 不變  
> **狀態**：本輪 **已落地**；誠實結論見 §0／§6

---

## 0. 一句話結論

**Finished? Partially solid for HK mock path — yes for Gemini→DeepSeek pre-quote remap + 50/50 profiles; not fully solid for multimedia Minimax / VPN / live OR.**

- **Done**：每位 catalog worker 有顯式 `geo_profile`；`GEO_ROUTING_MODE=enforce` 時 Official／My Crew Quote／validate resolve **自動同 capability class remap**；HK／XX／unknown → `asia_primary`；US Gemini 仍可用；post-quote 跨 logical **仍禁止**。  
- **Not fully solid**：無 runtime_ready Minimax **媒體** worker；多媒體 class 若被擋且無同 class peer → 明確 `WORKER_GEO_UNAVAILABLE`（不會假裝 DeepSeek 做 video）；VPN／真 CF country／真 OpenRouter 403 留給下一 session。

---

## 1. 交付摘要

| 項目 | 狀態 |
|------|------|
| Per-worker `geo_profile`（catalog SSOT） | ✅ 50/50 寫入 `plan/worker-catalog.json`；runtime `ensureCatalogWorkerGeoProfiles` 補洞 |
| Eligibility 改吃 profile（`allow_market_tiers`／`deny_countries`） | ✅ Gemini 系 → `other_known` only |
| Pre-quote auto-remap（Official + My Crew） | ✅ enforce only；shadow 不算／不換 |
| Remap metadata | ✅ `remapped_from`／`remapped_to`／`requires_requote`／`geo_remaps[]` |
| Lane B 跨模型 | ✅ 仍空；未恢復 |
| HK vitest | ✅ 見 §4 |
| Frontend UX | ❌ 未做（API／snapshot 已透明） |

### My Crew 選擇（已文件化）

**與 Official 相同：在 `resolveMyCrewStepsForExecution`（validate + Quote）enforce 時 auto-remap。**  
存檔的 `worker_ref` 可仍是 Gemini；resolve／Quote snapshot 凍結 remapped worker。無 eligible peer → `WORKER_GEO_UNAVAILABLE` + `suggested_worker_refs`（不 silent 跨 class）。

### Shadow vs enforce

| Mode | Remap | Deny |
|------|-------|------|
| `off`／`shadow`（預設） | 否 | 否（`apply=false`） |
| `enforce` | 是（pre-quote／resolve） | 無 peer 才 error |

---

## 2. Geo profile schema

```ts
geo_profile: {
  capability_class: string;           // 通常 = id 第一段
  asia_safe: boolean;
  allow_market_tiers: ('asia_primary'|'other_known')[];
  deny_countries: string[];           // ISO upper
  replacement_family: string;         // deepseek|gemini|seedance|minimax|…
  preferred_replacement_family: string | null;
  multimodal: boolean;
  source: 'catalog' | 'derived';
  notes?: string;
}
```

- Catalog 有欄位 → SSOT；缺則 `deriveWorkerGeoProfile`（deterministic）。  
- `loadSeedCatalog`／D1 `parseRow` 皆 `ensureCatalogWorkerGeoProfiles`。  
- Policy version bump：`asia_primary.v2.2026-08-04`。

---

## 3. Coverage table（50/50）

| # | Worker | asia_safe | tiers | family → preferred | ready | Profile |
|---|--------|-----------|-------|--------------------|-------|---------|
| 1 | quality_inspector.junior.deepseek-v4-flash | Y | both | deepseek→- | Y | Y |
| 2 | writer.mid.gemini-3.5-flash-lite | N | other_known | gemini→deepseek | Y | Y |
| 3 | writer.mid.deepseek-v4-flash | Y | both | deepseek→- | Y | Y |
| 4 | graphic_designer.junior.seedream-5.0-lite | Y | both | seedream→- | Y | Y |
| 5 | image_editor.mid.riverflow-2.0-fast | Y | both | riverflow→- | Y | Y |
| 6 | animator.mid.seedance-2.0-fast | Y | both | seedance→- | Y | Y |
| 7–18 | media／speech／3d（seedance mini、grok STT、lyria、heygen、tripo…） | mix | both* | family→seedance/minimax/… | N | Y |
| 19–26 | local utilities（assembler／converter／normalizer…） | Y† | both | local / flux→seedream | mix | Y |
| 27–33 | clerks／interns／kling／ocr／seedream pro | mix | both* | … | N | Y |
| 34–35 | researcher junior DeepSeek／senior Gemini | Y／N | both／other_known | deepseek／gemini→deepseek | Y | Y |
| 36–37 | planner DeepSeek／Gemini | Y／N | both／other_known | … | N | Y |
| 38–50 | stubs／krea／ling／minimax／coders／gpt… | mix | both* | … | N | Y |

\* Gemini 系（3 workers）= `other_known` only。其餘 Phase-1 仍 **允許雙 tier**（僅 Gemini 硬擋）；`asia_safe=false` 影響 remap **偏好**，不自動 deny。  
† `image_extender.utility.runware`（flux）`asia_safe=false` 但仍雙 tier eligible（未擴 denylist）。

**Coverage verdict：50/50 explicit `geo_profile` = Y.**

Hard-denied under `asia_primary` today：

- `writer.mid.gemini-3.5-flash-lite`  
- `researcher.senior.gemini-3.1-pro-preview`  
- `planner.assistant.gemini-3.5-flash-lite`（未 ready）

---

## 4. Remap 行為

| 路徑 | enforce 行為 |
|------|----------------|
| Planner allowlist | 剔除 geo-ineligible（不 remap palette；只顯示可用） |
| My Crew validate／Quote resolve | step denied → **auto-remap** 同 class best peer；無 peer → error+suggest |
| Official `createQuote` | `computeQuote` 後 `applyGeoRemapToOfficialQuote`；重算 Credits；寫入 `geo_remaps` |
| Public My Crew | 同 My Crew Quote 路徑 |
| Execute region-403 | **僅**同 logical binding；**禁止**跨模型（Lane B 空） |

排名（deterministic）：preferred_family → asia_safe → asia-safe family → multimodal match → tier → id。

文字／writer：Gemini → `writer.mid.deepseek-v4-flash`。  
多媒體：同 class asia-safe（Seedance／Seedream／Riverflow）；**不**用 DeepSeek 頂 video。  
Minimax：`developer.mid.minimax-m3` 已標 asia_safe＋multimodal，但 **未 runtime_ready** → 尚不能當媒體 remap 目標。

---

## 5. HK 測試結果

```bash
npx vitest run \
  worker/src/geo \
  worker/src/planner/worker-context.test.ts \
  worker/src/execute/execute.test.ts \
  worker/src/pricing/my-crew-quote.test.ts \
  worker/src/quotes/quotes.test.ts \
  worker/src/tasks/my-crew-quote-task.test.ts \
  worker/src/orchestration-integration.test.ts \
  worker/src/catalog/resolve-worker-ref.test.ts \
  worker/src/pricing/pricing.test.ts
```

**結果（2026-08-04）：9 files / 96 tests passed。**

| 意圖 | 結果 |
|------|------|
| HK／XX／null → asia_primary；Gemini deny | ✅ |
| My Crew Gemini → remap DeepSeek + metadata | ✅ |
| Official PDF／idea-to-video HK remap writer；媒體步驟保留 Seedream／Seedance | ✅ |
| shadow 不 remap；US 保留 Gemini | ✅ |
| region-403 不跨 logical | ✅（既有 execute tests） |
| 50 workers 皆有 profile | ✅ |
| animator 無 peer → null（非 DeepSeek） | ✅ |

---

## 6. Solidity verdict

| 面向 | 評分 | 說明 |
|------|------|------|
| Profile SSOT | **Solid** | 50/50 catalog + ensure on load |
| Text remap HK | **Solid** | Official + My Crew + tests |
| Official Quote geo | **Solid**（本輪關閉 `10`／`11` 缺口） | |
| Multimedia Minimax | **Gap** | 無 ready Minimax media；現依 Seed* |
| Post-quote | **Solid（刻意封閉）** | Lane B 空 |
| VPN／live CF／OR | **未測** | 下一 session |
| FE suggestion／toast | **未做** | |

**Overall：implementation solid for HK mock + Gemini writer remap; not launch-complete for full media geo matrix or VPN.**

---

## 7. Gaps for next session（VPN）

1. 真 `request.cf.country=HK`（或 VPN egress）+ `GEO_ROUTING_MODE=enforce` smoke。  
2. OpenRouter live Gemini region-403 → 確認仍 `NEEDS_REQUOTE`、無跨模型。  
3. 若產品要「多模態 → Minimax」：上架 runtime_ready Minimax（或同等）媒體／multimodal worker，再擴 preferred。  
4. 可選：擴 `allow_market_tiers`／denylist 到 GPT／Grok 等（今日僅 Gemini 硬擋）。  
5. Frontend：顯示 remapped Role-forward／requote 提示。  
6. Crew-creation 流程文件：見 sibling `13-*`（本 agent 未改）。

---

## 8. Key files changed

| 檔案 | 變更 |
|------|------|
| `plan/worker-catalog.json` | 50 workers `geo_profile` |
| `worker/src/geo/types.ts` | `WorkerGeoProfile`／`GeoRemapRecord` |
| `worker/src/geo/capability.ts` | `capabilityClassOf` |
| `worker/src/geo/profile.ts` | derive／resolve／ensure |
| `worker/src/geo/remap.ts` | suggest／pickBest |
| `worker/src/geo/filter.ts` | eligibility via profile |
| `worker/src/geo/suggest.ts` | re-export |
| `worker/src/geo/seed-policy.ts` | policy v2 |
| `worker/src/geo/geo-policy.test.ts` | HK remap／profile／official |
| `worker/src/pricing/my-crew-quote.ts` | auto-remap + official helper |
| `worker/src/quotes/service.ts` | Official Quote geo remap |
| `worker/src/catalog/seed.ts`／`store.ts` | ensure profiles |
| `worker/src/catalog/document-types.ts` | `geo_profile` 型別 |
| `worker/src/planner/worker-context.ts` | pass profile fields |
| `worker/src/pricing/service.ts` | snapshot remap fields |
| `plan/enhncement/geo-aware-assistant/README.md` | pointer |
| **本檔** `12-crew-geo-remap-and-profiles-report.md` | |

未改：`13-*`、`LANE_B_REGION_FALLBACK_MODELS`、未 commit。
