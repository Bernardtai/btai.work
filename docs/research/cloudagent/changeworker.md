# Cloudflare-first Worker 推論：實作計畫

> **已被補洞／執行時請看：** [final-approach.md](./final-approach.md)（2026-08-14）。本檔保留為何、裁決、現況拓撲與分期；**wait loop／ingest 矩陣／`runLaneB` 只組 OpenRouter candidates** 等缺口以 final-approach 為準。勿刪本檔。
>
> 狀態：research／planning（**不實作程式、不 commit**）  
> 日期：2026-08-14  
> 裁決：**維持 ADR-0008 設計；新增 provider `workers-ai`；官方 Crew 預設選「夠用」的 `@cf/` hosted。不重寫 Worker 模型。**

附檔：[geo-hosted-models.md](./geo-hosted-models.md) · [model-tier-mapping.md](./model-tier-mapping.md) · [pdf-and-qc.md](./pdf-and-qc.md) · HK probe：[hk-model-probe.md](./hk-model-probe.md)

---

## 1. 問題

生產文字路徑是 **OpenRouter + Runware**（ADR-0008）。體感過慢：

1. OpenRouter 多一跳＋Gemini **region-403**（ADR-0015；`asia_primary` denylist 含 `gemini`）。
2. 官方 live pipeline 為躲 403 **硬編碼 Runware `deepseek:v4@flash`**，繞過 catalog `bindings[].priority`（`proposal-pipeline.ts` 等）。
3. Lane B `pickPreferredBinding` **硬偏好 OpenRouter**，即使 catalog 把別家設為 priority 1。
4. CONTEXT 仍寫「PDF writer 文字 → OpenRouter」——與 asia 產品現實衝突。

Cloudflare Workers AI 的 `@cf/` **hosted** 模型跑在 edge GPU，文件**未**公布 per-country block，延遲與 geo 都較可控。第三方 AI Gateway 模型（Veo、Wan）**不是**本計畫的 default。

---

## 2. 目標

1. 預設推論（官方 Crew 文字步驟、平台 Planner）改為 **Cloudflare-hosted `@cf/`**，OpenRouter／Runware 當 **同 logical model** 的 fallback 或用戶自選高價 SKU。
2. 查清哪些 `@cf/` 能吃 **TEXT**（及 vision）。
3. 文件（PDF／DOCX）現況與改後：哪些步驟上 CF、哪些維持 local。
4. QC 現況與強化（便宜 inspector＋Guard＋僅 FAIL 升級）。
5. 對齊真實 catalog／ADR／程式，不發明矛盾架構。
6. 回答：現有多 provider 設計 **能否**讓 CF 當 first？還是必須整套重寫？
7. 核對 gpt-oss、Gemma、glm-5.2 等 **有無 geo-block**（見附檔）。
8. 官方建 Crew：**永遠「夠用」+ 優先 `@cf/`**；用戶可選更貴 Worker（Kimi 等）。

---

## 3. 非目標

- 本檔不改 code、不 publish catalog、不 bump `catalog_version`。
- 不把所有 Worker 塌成同一個 Cloudflare 模型。
- 不把 intern（0 Credits）改綁付費 `@cf/`。
- 不宣稱 `@cf/`＝用戶國家資料落地（Workers AI **不支援** Regional Services）。
- 不做 `@cf/` T2V／I2V（2026-08-14 **沒有** hosted 影片模型）。
- 不把 AI Gateway 第三方（`google/veo-3.1` 等）當 edge default。
- 不恢復跨 logical model 的 `LANE_B_REGION_FALLBACK_MODELS`。
- 不新增第 13 個 official crew id。
- 不把 FLUX 靜默換成 Seedream 的「同一設計師」。

---

## 4. 裁決：Cloudflare-first bindings，不重寫

### 4.1 一句話

**能。** Worker 已經是「角色＋單一邏輯模型＋多 provider bindings」。缺的是第三個 adapter `workers-ai`，以及 **停止硬編碼 OpenRouter／Runware 當 primary**。

不需要改：Wallet Quote→Reserve→Capture；用戶只見職級；fallback＝同模型不同 provider；region 耗盡 → `WORKER_GEO_UNAVAILABLE`；rate basis＝最貴 provider ×2。

### 4.2 現況拓撲（code）

```
Worker（角色；id = {role}.{tier}.{logical_model_slug}）
    └── 恰好一個 logical_model_id
            └── bindings[]  { provider, provider_model_id, priority, cost_basis_* }
                    ├── openrouter   → worker/src/providers/text/openrouter.ts
                    └── runware      → worker/src/providers/text/runware.ts
                                      worker/src/providers/runware.ts（圖／影）
```

權威：`docs/adr/0008-multi-provider-routing-credit-rate-cards.md`、`plan/worker-catalog.schema.md`、`plan/worker-catalog.json`（`providers: ["runware","openrouter"]`）。

執行：

| 路徑 | 檔案 | 實際選模 |
|------|------|----------|
| Lane A local_tool | `execute/dispatch.ts` `runLaneA` | SkillRunner；無 AI provider |
| Lane B 文字 | `runLaneB` | `pickPreferredBinding` → **先找 openrouter**，再 `crossProviderFallbackBindings`（僅 `runware`/`siliconflow`） |
| 官方 Crew live | `providers/*-pipeline.ts` | **寫死** RW DeepSeek 或 OR Gemini／Seedream／Seedance |
| Planner | CONTEXT：OR DeepSeek → RW DeepSeek | 平台帳；`intern.zero` 對用戶 |

`executeText`（`registry.ts`）只認 `openrouter` | `runware` | `mock`。`TextProviderName` 同。`wrangler.jsonc` **沒有** `AI` binding；`ATTACHMENT_TO_MARKDOWN=off`。`env.AI` 僅出現在 attachments toMarkdown adapter（可選、未開）。

### 4.3 目標拓撲（additive）

```
Worker（不變）
    └── logical model（不變：一 worker 一模型）
            └── bindings[]  priority 升序
                    ├── workers-ai   @cf/author/model     ← 官方／預設 p1（若有 hosted 等價）
                    ├── openrouter   …
                    └── runware      …
```

`pickPreferredBinding` 改為 **只按 `priority`（再 cost）**，刪除「OpenRouter 特權」。  
`crossProviderFallbackBindings` 納入 `workers-ai`。  
`executeText` 增加 `workers-ai` → `env.AI.run()`。  
官方 pipeline **改讀 Quote `allowed_bindings`**，禁止另寫一套模型表。

### 4.4 為何不是「一個 CF 模型打天下」

ADR-0008：計價單位＝logical model。Kimi 與 glm-4.7-flash 成本差一個數量級；能力（vision coding vs 夠用寫手）不同。用戶選 **職級 SKU**。官方選夠用。Collapse 會破壞 rate card 與 Role-forward。

---

## 5. 兩本 Cloudflare 目錄

| | `@cf/` hosted | AI Gateway 第三方 |
|--|---------------|-------------------|
| 例 | `@cf/openai/gpt-oss-20b`、`@cf/zai-org/glm-4.7-flash` | `google/veo-3.1`、`alibaba/wan-2.7-i2v` |
| 本計畫 default | **是** | **否** |
| geo | 文件無 per-country block | 繼承 partner；可 403 |
| DLS Regional Services | **✘**（<https://developers.cloudflare.com/data-localization/compatibility/>） | Gateway 亦不支援 RS |

**Partner 標籤的 `@cf/`**（FLUX.2 klein、Leonardo、Deepgram）：走 Workers AI API，但可能是 partner 推論。官方預設 **只用無 Partner 標籤的 hosted**（文字：glm／gpt-oss／gemma-4／qwen3／llama-4-scout／llama-guard；圖：僅 `flux-1-schnell` 當 preview SKU）。

詳：[geo-hosted-models.md](./geo-hosted-models.md)。

---

## 6. 官方 Crew picker vs 用戶自選

### 6.1 平台建立／改官方 Crew（永遠）

排序（人工＋未來 helper，不是 runtime 靜默換模）：

1. 該步驟 capability 是否有 **純 `@cf/` hosted** 且品質 **夠用**？有 → 建／改成該 logical model 的 Worker，`workers-ai` priority＝1。
2. 沒有 hosted 等價（影片、Seedream、Riverflow、3D、音樂）→ 維持 Runware／現況。
3. **不要**為「更好一點」選 Kimi／glm-5.2／Gemini／gpt-oss-120b。
4. 換官方 `worker_id` 必須走 ADR-0011／0012 Launch Standard（新 sample、lifecycle-check）。不可執行期把 Gemini worker 偷偷改打 GLM。

「夠用」操作定義（文字）：能穩定產出 Markdown 結構、跟隨用戶語言、不發明 provider 名、通過該 Crew 的 semantic gate。**glm-4.7-flash 為官方文字預設。** Vision 步驟：gemma-4-26b-a4b-it 或 llama-4-scout。

### 6.2 用戶 Edit Crew／Markets 選 Worker

用戶只見人名＋職級＋Credits。可選更貴員工，例如：

- `developer.mid.kimi-k2.7-code`（可加 CF binding 當 p1；rate basis 跟較貴者）
- `writer.mid.gemini-3.5-flash-lite`（geo-fragile；asia_primary 可能 Quote 不到）
- 未來 `developer.mid.glm-5.2`

官方模板 **不**引用這些，除非 capability 沒有 cheaper hosted 等價。

### 6.3 intern＝0 Credits

`intern.zero` 僅當 primary USD＝0。`@cf/openai/gpt-oss-20b` 是 **$0.20/$0.30**，**不能**當實習生。現況 `clerk.intern.gpt-oss-20b-free` 等維持 OR `:free`。**禁止**在 intern worker 上加付費 CF binding（會抬高 max-cost basis）。

---

## 7. 文字模型（摘要）

完整表：[model-tier-mapping.md](./model-tier-mapping.md)。

能吃 **TEXT in → TEXT out** 的推薦 `@cf/`（2026-08-14）：

| 用途 | `@cf/` id | Vision | 官方預設？ |
|------|-----------|--------|------------|
| 寫手／研究／QI／Planner | `@cf/zai-org/glm-4.7-flash` | 否 | **是** |
| 更快／更小 | `@cf/qwen/qwen3-30b-a3b-fp8` | 否 | junior 可 |
| intern-adjacent 付費 | `@cf/openai/gpt-oss-20b` | 否 | QI escalate／輕量 reasoning |
| 重 reasoning | `@cf/openai/gpt-oss-120b` | 否 | 否（貴） |
| 多模態寫手 | `@cf/google/gemma-4-26b-a4b-it` | **是** | 需看圖時 |
| 多模態 | `@cf/meta/llama-4-scout-17b-16e-instruct` | **是** | 備選（Llama 授權） |
| 用戶貴 SKU | `@cf/moonshotai/kimi-k2.6`、`kimi-k2.7-code`、`@cf/zai-org/glm-5.2` | Kimi 是 | **否** |
| Deprecated | `gemma-3-12b-it`、`gemma-7b-it` | — | **勿新綁** |

**不可**把 GLM binding 加到 `writer.mid.gemini-3.5-flash-lite`（不同 logical model）。官方改 **新 worker_id** `writer.mid.glm-4.7-flash`。

---

## 8. 影像

| 路徑 | 模型 | Primary |
|------|------|---------|
| 官方插圖／壁紙品質 | Runware Seedream 5.0 lite／pro | **維持 Runware** |
| 修圖 | Riverflow | **維持** |
| 預覽／草稿圖 | `@cf/black-forest-labs/flux-1-schnell`（hosted、非 Partner） | **新 SKU**，HITL 後再 Seedream |
| FLUX.2 klein 4b／9b | Hosted **+ Partner** | 非官方 default |

Seedream lite 現況 ~4000 Credits／圖；schnell 粗估 ~108 Credits／圖。不同 logical model → 不同 Worker。

---

## 9. 影片／3D／音樂

2026-08-14：**沒有** `@cf/` T2V／I2V。`official.snow-scene-short`、`official.idea-to-video-concept` 的 **I2V 維持 Seedance／Runware**。

可上 CF 的只有 **文字子步驟**（idea brief、shot plan；snow 內鏈 vision 可評估 Gemma-4／Scout／Kimi CF）。Mux／BGM 仍 `video_processor.utility.local`。

---

## 10. PDF／文件

見 [pdf-and-qc.md](./pdf-and-qc.md)。

| 步驟 | 現況 | 改後 |
|------|------|------|
| Writer | Catalog＝Gemini；live＝RW DeepSeek | **CF glm-4.7-flash**（新 worker）；pipeline 改讀 bindings |
| 插圖 | Seedream | **不變** |
| 組裝 | `document_assembler.utility.local` | **不變** |
| Document Intelligence | 純 local | **不變**；可選 `AI.toMarkdown` |

CONTEXT「PDF writer → OpenRouter」改為「官方 PDF writer → workers-ai hosted；OR／RW 僅同模型 fallback」。這是文件修正，實作階段同步 CONTEXT。

---

## 11. QC

見 [pdf-and-qc.md](./pdf-and-qc.md) §3–4。

現況：`quality_inspector.junior.deepseek-v4-flash`；`official.qa-polished-brief-pack` 三步；發布另有 semantic-quality-gates。

強化（仍多 Worker，不 collapse）：

1. 可選 `@cf/meta/llama-guard-3-8b` 安全分類（unsafe → 明示失敗）。
2. 主 QI → glm-4.7-flash。
3. **僅 FAIL** 再 `quality_inspector.mid.gpt-oss-20b`（須進 Quote ceiling）。
4. 禁止自動升級 Kimi；禁止 QI 整篇重寫。

---

## 12. Geo（結論）

詳：[geo-hosted-models.md](./geo-hosted-models.md)。

- Cloudflare **未**公布 gpt-oss／Gemma／GLM／Qwen／Llama 4／Kimi hosted 的國家封鎖。
- 帳號限制：kimi-k2.6、kimi-k2.7-code、glm-5.2 需 Workers Paid（403 **5035**，不是用戶國 geo）。
- 「無 geo-block」≠ DLS 落地。Workers AI Regional Services＝✘。
- 授權（Llama、Gemma、BFL）仍可能限制商用 — 法務複核。
- ADR-0015 不變。seed denylist 是 `gemini` 不是 `gemma`。
- Partner／Gateway 第三方仍可能 403；同模型下一 binding，否則 `WORKER_GEO_UNAVAILABLE`。

---

## 13. 分期實作

建議 flag：`WORKERS_AI_INFERENCE=off|shadow|enforce`（比照 `GEO_ROUTING_MODE`）。Unset＝`off`。Shadow：打 CF 但生產仍走舊 primary，只記 latency。Enforce：catalog priority 生效。

### Phase 0 — 契約（不碰生產路徑）

- `plan/worker-catalog.schema.md`：`providers[]` 允許 `workers-ai`；binding `provider_model_id` 形如 `@cf/...`。
- `worker/src/providers/text/types.ts`：`TextProviderName` 加 `'workers-ai'`。
- 測試：mock `env.AI.run`。
- wrangler **dev** 加 `ai: { binding: "AI" }`（production 同步）。**不要**把 secrets 寫進文件。

### Phase 1 — Adapter + 選模修正（關鍵路徑）

檔案：

- 新 `worker/src/providers/text/workers-ai.ts`（`env.AI.run`，usage tokens → `ProviderUsage`）
- `registry.ts` `executeText` 分支 `workers-ai`；缺 binding → `WORKERS_AI_BINDING_MISSING`（**禁止** fallback mock 當 live）
- `execute/resolve.ts` `pickPreferredBinding`：sort by priority only
- `execute/dispatch.ts` `crossProviderFallbackBindings`：fallback set 含 `workers-ai`；candidates＝全部 bindings 依 priority，不是「OR 清單 + RW」
- `execute/execute.test.ts`：更新「prefer openrouter」假設；新增 CF p1 → OR p2；region-403 仍不跨模型

Lane B 研究／My Crew 文字步驟即可受益（若 catalog 已寫 CF binding）。

### Phase 2 — Catalog seed（新 worker，不刪舊）

- 頂層 `providers` 加 `workers-ai`
- 新 `lm.glm-4.7-flash`、`writer.mid.glm-4.7-flash`、`quality_inspector.junior.glm-4.7-flash`、`researcher.junior.glm-4.7-flash`、`planner.assistant.glm-4.7-flash`
- 新 rate cards（**不要**重用 `text.mid` Gemini 卡）
- intern **不動**
- `writer.mid.gemini-*` 保留為用戶 SKU
- 用 `creditsPer1kTokensFromUsdPerM` 重算；`node docs/research/scripts/enrich-worker-catalog.mjs` 若仍是 SSOT 則延伸
- `geo_profile.asia_safe: true`；notes 寫「無公布國家封鎖、非落地」
- Admin draft→publish；bump `catalog_version`

Kimi：同 logical 加 CF p1 **或** 獨立 SKU（見 mapping 檔）。若加到同一 logical，**用戶價可能上升**（CF $0.95/$4 > OR $0.73/$3.50）——必須產品接受。

### Phase 3 — 官方 pipeline 去硬編碼

`proposal`／`illustrated-pdf`／`qa-brief`／`knowledge-brief`／`idea-to-video`（文字）／`social-post`／`brand-visual` 改 `allowed_bindings`。

官方 Crew JSON 的 `steps[].worker_id` 改指向 glm writer／QI。重跑 Launch Standard。

Planner：CONTEXT 改「A-server workers-ai glm-4.7-flash primary；DeepSeek OR／RW 僅當 **另一個** planner worker 或同模型 fallback」。因 logical model 不同，**新 planner worker**，不是在 DeepSeek planner 上掛 GLM binding。

### Phase 4 — 影像 preview（可選）

新 `graphic_designer.intern` **不可**用付費 schnell 冒充 intern。用 junior `graphic_designer.junior.flux-schnell` 低價卡。官方插圖 Crew **不**自動改指它。

### Phase 5 — QC 升級

Guard worker + FAIL escalate。QA Crew Quote 含最壞 escalate。Llama 授權不過則跳過 Guard。

Flag `enforce` 需 Owner／QA：TW／HK latency、官方 12 crew mock E2E、至少 proposal＋qa-brief＋idea brief 的 live sample。

---

## 14. Rate card 重算（ADR-0008）

公式已鎖：`worker/src/catalog/credit-rate.ts`。

```
credits_per_1k = round2(usd_per_m × 2000 / 12)
basis = max(bindings.cost)
intern = 0 僅當 max cost = 0
Capture 不依 live USD 重算
```

glm-4.7-flash 單綁：~**10.00 / 66.67** Credits per 1k in/out（vs 現況 Gemini mid **50 / 416.67**）。官方 PDF Quote 應明顯下降；須重算 `estimated_credits_standard` 與 Launch Standard ceiling 表。

**不要**把 CF writer 掛在 `text.mid.*` 卡上（那是 Gemini 成本）。

USD_PER_CREDIT 常數不變（$12 → 1M Credits）。

---

## 15. 測試

| 層 | 要證明 |
|----|--------|
| Unit adapter | `env.AI.run` 被呼叫正確 model id；tokens 進 usage |
| pickPreferredBinding | priority 1＝workers-ai 即使有 OR |
| Fallback | CF 429 → 同模型 OR；**不**改 logical model |
| Geo | Gemini worker asia_primary ineligible；glm writer eligible |
| Intern | intern worker 無付費 CF binding；rate 仍 0 |
| Pipeline | proposal 不再在有 CF binding 時先打 RW DeepSeek |
| Assembler | 無 AI 呼叫 |
| QI | heading schema；FAIL 才第二模型（若實作 escalate） |
| Launch | `crew:lifecycle-check` 在 worker_id 變更後 |
| 迴歸 | `execute.test.ts` region-403 仍 `WORKER_GEO_UNAVAILABLE` |

`MOCK_AI_PROVIDERS` 路徑維持非 placeholder artifact。

---

## 16. 風險

| 風險 | 緩解 |
|------|------|
| CF 容量 429／3040 | 同模型 OR／RW fallback；否則 fail closed |
| glm 中文／結構不如 Gemini | 官方「夠用」門檻＋sample rubric；用戶仍可選 Gemini SKU |
| intern 與 gpt-oss 名稱混淆 | 產品名不暴露 model；文件禁止 intern＝CF 付費 |
| Kimi 加 CF 導致漲價 | 獨立 SKU 或接受 max×2 並溝通職級價 |
| Llama／Gemma 商用條款 | 法務；不行就 glm-4.7-flash／qwen3 |
| Partner FLUX 被誤當無 geo | 官方預設不用 klein |
| pipeline 與 catalog 再漂移 | Phase 3 刪硬編碼；lifecycle 檢查 worker_id＝live 路徑 |
| `env.AI` 未綁生產 | flag enforce 前 checklist；缺 binding 失敗明確 |
| Planner 換模型影響 Grill JSON | 新 planner worker＋unpaid eval 重跑 `assistant:official-tools-eval` |

---

## 17. 強化（非 MVP 必要）

- **AI Gateway cache**（`env.AI.run(..., { gateway: { id } })`）：重複 system prompt／官方 template 可降延遲。注意 cache 與用戶資料隔離。Changelog 2026-08-07 unified billing。
- **Streaming**：Lane B／Chat 可先 stream；Task artifact 仍等完整（MVP 無 WebSocket，僅 HTTP）。
- **Batch**：Llama-4 Scout 標 Batch；QC 大量 checklist 可考慮。非官方同步 Task 首選。
- **Preview-then-upscale 圖**：schnell preview Artifact → 用戶確認 → Seedream；兩 Quote 或 HITL append。
- **Inspector escalate**：§11。
- **toMarkdown**：開 flag 強化附件；非 PDF writer。

---

## 18. 實作時會動到的檔（清單）

不在本研究實作。預期：

- `plan/worker-catalog.json`、`plan/worker-catalog.schema.md`、`plan/worker-roster.md`
- `worker/src/providers/text/*`、`registry.ts`
- `worker/src/execute/resolve.ts`、`dispatch.ts`、`execute.test.ts`
- `worker/src/providers/*-pipeline.ts`
- `wrangler.jsonc`（`ai` binding；**無 secrets**）
- `CONTEXT.md` 官方 binding 表（實作合併時）
- 可選：`worker/src/geo/seed-policy.ts` 註解（Gemma ≠ Gemini）
- 官方 crew sample manifests（換模後 SHA）

ADR-0008 本身 **不需要新 ADR** 若只加 provider（文件已寫「未來可加 provider」）。若官方預設從 OpenRouter 改 workers-ai，用 **ADR-0008 短補充** 或 CONTEXT 修訂即可，不必推翻多 binding 模型。

---

## 19. 驗收標準（enforce 前）

1. 官方文字步驟：catalog + live pipeline 都先打 `@cf/`，不再先打 Gemini 或硬編碼 DeepSeek。
2. 用戶仍可在 Edit Crew 選 Kimi／Gemini 等較貴 SKU（geo 允許時）。
3. intern 仍 0 Credits，且無付費 CF binding。
4. 影片 Crew I2V 仍 Runware。
5. Assembler 仍 local。
6. Region／容量失敗：同模型 fallback 或明示 `WORKER_GEO_UNAVAILABLE`，無 silent paid recovery。
7. 12 個 official executable 仍通過 Launch Standard（換 writer 的 crew 已重產 sample）。
