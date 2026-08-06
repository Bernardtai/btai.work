# 03 — OpenRouter Geo-block／模型挑選策略

> 問題：OpenRouter／底層 provider **沒有**「全球萬能模型」。同一 logical model 在不同國家可能 403；不同 endpoint 的 privacy／參數支援也不同。  
> 目標：用 **Catalog 證據 + 請求地區** 挑合法 binding，而不是執行時碰壁再亂換模型。

---

## 1. 現況痛點

- Day-1 已見：Gemini 等路徑回 `403`／`not available in your region`（見 `dispatch.ts` `isOpenRouterRegionBlockedError`）。  
- 權宜：`LANE_B_REGION_FALLBACK_MODELS` 改打 DeepSeek／Kimi — **跨 logical model**，違 ADR-0008。  
- Catalog binding 只有 `provider` + `provider_model_id` + priority／cost — **無** supported countries、endpoint slug、privacy contract。

---

## 2. 選模原則（平台側）

1. **用戶永不選 model ID** — 只見 Role／職級（`CONTEXT.md`）。  
2. **Logical model** 是計價與 Quote 單位；**binding** 是實際 provider endpoint。  
3. **Eligibility 在 binding**：同一 `lm.*` 可有多條 binding，各國 eligible 集合可不同。  
4. **OpenRouter 預設 fallback 不可信** — 必須顯式送硬限制（`order`／`allow_fallbacks`／`require_parameters`／`data_collection`／`zdr`），並與 Quote snapshot 一致。  
5. **禁止**用 Placement／US relay 規避 OpenAI 等 supported-countries 限制。  
6. **ZDR ≠ 地區** — retention 條件，不證明 processing region。  
7. **時點證據** — model／endpoint／price／privacy 需 `verified_at`／`expires_at`；過期不可當 READY。

一手來源索引見 `07-study-guides/openrouter-geo-blocks.md`。

---

## 3. Geo matrix 怎麼維護（建議作業流）

```text
官方來源／合約
    │  import + review
    ▼
policy_registry 條目（versioned, sourced, expiry）
    │  ref
    ▼
每個 binding：service_eligibility_policy_ref + execution_policy_ref
    │  probe（staging／shadow）
    ▼
effective capability = model宣告 ∩ endpoint實際
    │
    ▼
publish gate：缺 evidence／過期 → 不可標 eligible
```

### 3.1 建議欄位（概念；正式 schema 見原文 §3.2）

| 欄位 | 用途 |
|------|------|
| `countries.allow`／`deny`／`default`／`unknown` | Product gate |
| `source.url`／`retrieved_at`／`source_revision` | 可审计 |
| `processing_regions`／`residency_guarantee` | 誠實標註（多數為 `global_unspecified`／`none`） |
| `privacy_contract` | data_collection／zdr／training |
| `effective_capabilities` | input／output modalities、context、parameters |
| `verified_at`／`expires_at`／`capability_hash` | drift 失效 |

### 3.2 Unknown 請求

- 正規化：空、`XX`、不可信 → `unknown`。  
- **Enforce 建議**：只允許通過 `isGlobalOnlyEligible(...)` 的 binding（原文 §3.3A）。  
- **Shadow／早期 MVP**：可暫時 fail-open + 強烈 telemetry（與舊計畫和解；見 `00-validation.md`）。

---

## 4. 挑選演算法（簡化）

對某個 Worker（單一 logical model）：

```text
candidates = bindings sorted by priority (then cost)
eligible = filter(candidates, dual_gate ∧ privacy ∧ health ∧ modality)
if eligible empty → Worker 不進 Planner allowlist／不可 Quote
else frozen_order = eligible  // 寫入 Quote snapshot

runtime:
  try bindings in frozen_order only
  never inject models outside catalog binding set for this logical model
```

跨 logical model／職級替換：

- **只允許在 Quote 前**（preflight replacement family）  
- 必須同 modality contract、重新完整計價、用戶可見 Role-forward 結果  
- Quote 後 → `needs_requote`

---

## 5. Assistant／Planner 特別規則

| 路徑 | 策略 |
|------|------|
| Planner primary | 繼續 pin DeepSeek 0731（`CONTEXT`）；其 OpenRouter／Runware bindings 也要過 geo gate |
| Planner fallback | 僅同 logical DeepSeek 的 Runware binding（已符合 ADR-0008 精神） |
| Analyzer（未來） | 每 capability 獨立 primary／replacements（ACR）；失敗 → degraded，不污染 Paid Crew `model_routes` |
| Auto Router | 僅可當 **受約束** Assistant text fallback；不可補 Paid Crew／多模態缺口 |

---

## 6. 「沒有萬能模型」的產品語意

| 錯誤說法 | 正確說法 |
|----------|----------|
| 我們有 global model | 我們有 **per-country eligible binding 集合** |
| OpenRouter 會自動換到能用的 | 平台 **顯式** order／allow_fallbacks；失敗則 gap |
| 403 時換 Kimi 即可 | 除非 Kimi 是 **同一 logical model 的 catalog binding** 或已走 **requote** |
| ZDR＝歐盟落地 | ZDR 只談 retention；落地看 endpoint／合約 |

目前稽核結論（原文 §1.5）：**`all_location_guaranteed` Worker／Crew = 空集合**。產品文案與 Admin badge 不得暗示「全球保證」。

---

## 7. 最小運維 checklist

- [ ] 每個付費 binding 有 policy ref + source URL + expiry  
- [ ] Staging 對 TW／HK／unknown（及目標市場）做 matrix  
- [ ] Region 403 計入 `region_blocked` metric，且 **不**觸發跨模型自動重試  
- [ ] Probe 過期 → publish／runtime fail-closed 或降為 needs_review  
- [ ] Intern／free endpoint 不升格 production primary  

下一檔：[`04-worker-routing.md`](./04-worker-routing.md)。
