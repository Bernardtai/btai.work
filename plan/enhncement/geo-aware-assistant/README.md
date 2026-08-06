# Geo-aware Assistant／Worker 路由 — 拆分計畫索引

> **狀態**：Phase 1 **實作中／核心已落地**（2026-08-04）；主政策見 `08`；Proposed ADR-0015  
> **建立**：2026-08-04（由 `geo-aware-assistant-worker-routing-plan.md` 拆分＋獨立驗證）  
> **原文（完整稿）**：[`../geo-aware-assistant-worker-routing-plan.md`](../geo-aware-assistant-worker-routing-plan.md) — 保留為 source／archive，本目錄為可閱讀與決策用拆分版  
> **✅ Unknown／fail 策略已裁決**：[`08-decision-fail-policy-and-flows.md`](./08-decision-fail-policy-and-flows.md) — 主政策 **`asia_default_capability_closed`**（Asia-default × Capability-closed）
> **✅ Phase 1 code**：`worker/src/geo/` + Planner／validate／Quote 接線；Lane B 跨模型 region fallback 已移除；flag `GEO_ROUTING_MODE`（預設 shadow）  
> **✅ Fallback／geo profile 白話澄清**：[`10-fallback-and-worker-geo-profile-clarification.md`](./10-fallback-and-worker-geo-profile-clarification.md) — 心智模型 vs shadow／enforce、三時刻 fallback、worker 無 per-field geo_profile、smoke 指令  
> **✅ Phase 1b**：[`11-phase1b-suggest-and-asia-writers.md`](./11-phase1b-suggest-and-asia-writers.md) — asia-safe DeepSeek writer + `suggested_worker_refs` on geo deny  
> **✅ Phase 1c（實作報告）**：[`12-crew-geo-remap-and-profiles-report.md`](./12-crew-geo-remap-and-profiles-report.md) — **50/50 `geo_profile`** + Official／My Crew **pre-quote auto-remap** + HK vitest  
> **📋 Crew 建立／使用 under geo（計畫）**：[`13-crew-creation-under-geo-plan.md`](./13-crew-creation-under-geo-plan.md) — Official／public remount、replacement 矩陣、geo profile、HK solid 標準

---

## 總體裁決（Validity Verdict）

| 項目 | 結論 |
|------|------|
| **Verdict** | **部分有效（partially valid）** — 核心架構健全；範圍須縮編；**unknown 衝突已由 `08` 裁決** |
| **可立即採納** | 四維位置分離、雙 gate、LLM 永不裁決政策、binding 級 policy SSOT、Quote 前後 fallback 界線、移除跨 logical-model region-403 fallback、**Asia-default × Capability-closed** |
| **需縮編／延後** | 完整 ACR＋CompositionEngine＋Auto Router＋多模態 analyzer＋URL adapter＋all-official region matrix（屬 Phase 2+ 或獨立計畫） |
| **投機／時點證據** | OpenRouter endpoint／pricing／geo matrix（2026-08-04 probe）；`all_location_guaranteed = ∅` 誠實 → 以 **Asia-safe 預設鏈＋明示 unavailable** 取代「全球保證」虛構 |

詳見 [`00-validation.md`](./00-validation.md)、決策全文 [`08-decision-fail-policy-and-flows.md`](./08-decision-fail-policy-and-flows.md)、執行期澄清 [`10`](./10-fallback-and-worker-geo-profile-clarification.md)。

### Top 3 風險

1. **~~ADR-0008 跨模型 region fallback~~ → Phase 1 已移除**：`LANE_B_REGION_FALLBACK_MODELS = []`；region-403 → 同模型 binding 或 `WORKER_GEO_UNAVAILABLE`／`NEEDS_REQUOTE`。~~deny 無 suggest／無 asia writer~~ → **Phase 1b 已補**（[`11`](./11-phase1b-suggest-and-asia-writers.md)）。~~Official Quote 未套 geo／無 per-worker profile~~ → **Phase 1c 已補**（[`12`](./12-crew-geo-remap-and-profiles-report.md)）。剩餘：Frontend UX、VPN／live OR、Minimax media ready；產品流程計畫見 [`13`](./13-crew-creation-under-geo-plan.md)。
2. **範圍膨脹 vs CONTEXT MVP**：原文把 Catalog geo、Assistant 多模態、Crew composition、Admin ACR、durable job TTL 綁成一包；易阻塞 Catalog／Admin 優先 sprint。
3. **~~unknown／缺 header 策略未和解~~ → 已裁決**：採 `asia_default_capability_closed`（缺訊號 → `asia_primary`；Quote 後 capability／logical-model 封閉）。舊計畫純 fail-open 與原文純 global_only fail-closed **皆不採為 P0 唯一策略**。詳見 [`08`](./08-decision-fail-policy-and-flows.md)。

---

## 閱讀順序（建議）

### 決策者／Owner（約 30–45 分）

1. 本 README（裁決＋方案摘要）
2. **[`08-decision-fail-policy-and-flows.md`](./08-decision-fail-policy-and-flows.md)** — fail 政策＋兩張 Mermaid 流程
3. **[`10-fallback-and-worker-geo-profile-clarification.md`](./10-fallback-and-worker-geo-profile-clarification.md)** — 心智模型 vs code、三時刻 fallback、smoke
4. **[`11-phase1b-suggest-and-asia-writers.md`](./11-phase1b-suggest-and-asia-writers.md)** — asia writer + suggest
5. **[`12-crew-geo-remap-and-profiles-report.md`](./12-crew-geo-remap-and-profiles-report.md)** — profiles + Official／My Crew remap + HK tests
6. **[`13-crew-creation-under-geo-plan.md`](./13-crew-creation-under-geo-plan.md)** — Crew 建立／Official／public remount；HK solid
7. [`00-validation.md`](./00-validation.md) — 有效性、缺口、矛盾
8. [`02-target-scheme.md`](./02-target-scheme.md) — 推薦方案 vs 現況
9. [`06-implementation-phases.md`](./06-implementation-phases.md) — 可落地分期

### 實作者（約 1–2 小時）

1. [`08-decision-fail-policy-and-flows.md`](./08-decision-fail-policy-and-flows.md) — 行為真相來源
2. [`10-fallback-and-worker-geo-profile-clarification.md`](./10-fallback-and-worker-geo-profile-clarification.md) — Phase 1 已做／未做／smoke
3. **[`12-crew-geo-remap-and-profiles-report.md`](./12-crew-geo-remap-and-profiles-report.md)** — 實作真相：profiles／remap／HK tests
4. **[`13-crew-creation-under-geo-plan.md`](./13-crew-creation-under-geo-plan.md)** — Crew remount／replacement／HK checklist（對齊 `12-*`）
5. [`01-existing-approach.md`](./01-existing-approach.md) — 今天程式怎麼做
6. [`04-worker-routing.md`](./04-worker-routing.md) — Worker／region 路由
7. [`03-model-geo-matrix.md`](./03-model-geo-matrix.md) — OpenRouter geo／選模
8. [`05-assistant-stability.md`](./05-assistant-stability.md) — Assistant 穩定服務
9. [`07-study-guides/`](./07-study-guides/) — 逐題深讀

### 完整原文

需要逐段 adversarial notes／測試矩陣全文時，回 [`../geo-aware-assistant-worker-routing-plan.md`](../geo-aware-assistant-worker-routing-plan.md)。

---

## 檔案樹

```text
plan/enhncement/geo-aware-assistant/
  README.md                      ← 本檔：索引＋裁決＋閱讀順序
  00-validation.md               ← 原文是否有效？缺口／風險／矛盾
  01-existing-approach.md        ← 現況（code + ADR）
  02-target-scheme.md            ← 推薦架構 vs 現況對照
  03-model-geo-matrix.md         ← OpenRouter geo-block／選模策略
  04-worker-routing.md           ← Worker／region 路由
  05-assistant-stability.md      ← 跨地區穩定服務 Assistant
  06-implementation-phases.md    ← 增量 rollout（精簡版）
  08-decision-fail-policy-and-flows.md  ← ✅ fail／unknown 決策＋雙流程圖
  09-phase1-test-report.md             ← Phase 1 vitest／mock 矩陣
  10-fallback-and-worker-geo-profile-clarification.md  ← ✅ fallback 三時刻／geo profile／smoke
  11-phase1b-suggest-and-asia-writers.md              ← ✅ asia writer + suggest metadata
  12-crew-geo-remap-and-profiles-report.md            ← ✅ profiles 50/50 + pre-quote remap + HK tests
  13-crew-creation-under-geo-plan.md                  ← 📋 Crew 建立／使用 under geo（HK solid 計畫）
  07-study-guides/
    README.md                    ← 學習順序
    openrouter-geo-blocks.md
    cloudflare-geo-routing.md
    model-fallback-chains.md
    dual-gate-policy.md
    catalog-policy-ssot.md
    assistant-capability-routes.md
    quote-snapshot-and-recovery.md
    mvp-scope-and-adr-conflicts.md
```

---

## 推薦穩健方案（5–8 要點）

穩定服務鏈：**偵測 → 市場檔 → 能力類別 → 雙 gate → fallback 界線 → 明示失敗**。

1. **偵測**：每次敏感請求由 server 讀 `request.cf.country`（非 client header、非 locale）；不永久存 country profile。
2. **Unknown → Asia-default**：缺／`XX`／untrusted → market tier `asia_primary`（Asia-safe／China-open 友善鏈），**不是** unrestricted fail-open，也**不是**空的 global_only fail-closed。見 [`08`](./08-decision-fail-policy-and-flows.md)。
3. **雙 gate（AND）**：`user_country product policy` × `provider account/egress execution policy`；CF country **不是** ToS／egress 合法證明。
4. **Capability-closed**：模型只在同 capability class 內 fallback／preflight 替換；Quote 後僅同 logical model binding（ADR-0008）。
5. **先修錯誤路徑**：~~移除跨模型 region fallback~~ → **Phase 1 已完成**；執行期僅同模型或 `NEEDS_REQUOTE`（見 [`10`](./10-fallback-and-worker-geo-profile-clarification.md)）。
6. **Assistant**：平台成本；Planner 維持 DeepSeek → Runware；unknown 仍走 `asia_primary`；缺鏈 → 明示 degraded／Grill。
7. **可觀測**：shadow／enforce flag；記錄 policy version、tier、gate 結果（不含 raw country 長期儲存）。
8. **誠實邊界**：`all_location_guaranteed = ∅`；產品不得宣稱全球任意國家同一套模型。

詳見 [`02-target-scheme.md`](./02-target-scheme.md)、[`05-assistant-stability.md`](./05-assistant-stability.md)、[`08`](./08-decision-fail-policy-and-flows.md)、[`10`](./10-fallback-and-worker-geo-profile-clarification.md)。

---

## 與 CONTEXT／ADR 的主要張力

| 來源 | 關係 |
|------|------|
| `CONTEXT.md` Assistant／Credits／Role-forward／無 silent paid recovery | **對齊** |
| ADR-0008 同 logical model binding fallback | **對齊**（跨模型 Lane B 已清空）；Quote 前同 class **suggest + auto-remap**（[`11`](./11-phase1b-suggest-and-asia-writers.md)、[`12`](./12-crew-geo-remap-and-profiles-report.md)） |
| ADR-0011／0012 Official lifecycle | 對齊；Official Quote geo remap 已接（[`12`](./12-crew-geo-remap-and-profiles-report.md)）；產品流程／HK solid 計畫見 [`13`](./13-crew-creation-under-geo-plan.md) |
| ADR-0013 Durable generation | 方向對；pilot-only 勿一次做全 Crew |
| `tasks/plan-worker-geo-availability.md` | **已由 `08` 裁決**：不採純 fail-open；採 Asia-default × Capability-closed |

---

## 明確不包含

- 本目錄文件不改產品程式、不 migration、不發布 Catalog、不付費 probe、不 commit
- 不用 US relay／VPN 規避 provider 地區限制
- 不新增第 13 個 official Crew
