# 職級 → Cloudflare-hosted 模型對照

> 研究日：2026-08-14  
> 公式 SSOT：`worker/src/catalog/credit-rate.ts`（ADR-0008）  
> 主計畫：[changeworker.md](./changeworker.md)

常數：`USD_PER_MILLION_CREDITS = 12`，`MARKUP = 2`。

```
credits_per_1k = round2(usd_per_m × 2000 / 12)
credits_per_unit = round2(usd_per_unit × 2 × 1_000_000 / 12)
rate basis = 該 logical model 最貴 provider binding 成本 × 2
```

下表 Credits 皆為 **僅 CF hosted 單綁** 時的 bake-in。若同一 logical model 再綁 OpenRouter／Runware 且對方更貴，**用戶價跟較貴者**（毛利留給便宜的 CF）。

intern.zero 規則（catalog `rate_cards.intern.zero.note`）：**只有 primary provider USD＝0 才能 0 Credits。禁止把付費 CF 模型包裝成實習生。**

---

## 1. `@cf/` 單價 → 2× Credits（文字）

| `@cf/` id | $/M in | $/M out | Credits / 1k in | Credits / 1k out | 1k in+out |
|-----------|--------|---------|-----------------|------------------|-----------|
| `qwen3-30b-a3b-fp8` | 0.051 | 0.335 | **8.50** | **55.83** | 64.33 |
| `glm-4.7-flash` | 0.06 | 0.40 | **10.00** | **66.67** | 76.67 |
| `gemma-4-26b-a4b-it` | 0.10 | 0.30 | **16.67** | **50.00** | 66.67 |
| `gpt-oss-20b` | 0.20 | 0.30 | **33.33** | **50.00** | 83.33 |
| `llama-4-scout-17b-16e-instruct` | 0.27 | 0.85 | **45.00** | **141.67** | 186.67 |
| `gpt-oss-120b` | 0.35 | 0.75 | **58.33** | **125.00** | 183.33 |
| `llama-guard-3-8b` | 0.48 | 0.03 | **80.00** | **5.00** | 85.00 |
| `kimi-k2.6` / `kimi-k2.7-code` | 0.95 | 4.00 | **158.33** | **666.67** | 825.00 |
| `glm-5.2` | 1.40 | 4.40 | **233.33** | **733.33** | 966.66 |

對照現況 catalog（OpenRouter 設價，2026-07-28）：

| 現況卡 | 基準 | Credits / 1k in | / 1k out |
|--------|------|-----------------|----------|
| `text.junior.*`（DeepSeek V4 Flash） | $0.14 / $0.28 | 23.33 | 46.67 |
| `text.mid.*`（Gemini 3.5 Flash Lite） | $0.30 / $2.50 | 50 | 416.67 |
| `text.kimi-k2.7-code.*` | $0.73 / $3.50 | 121.67 | 583.33 |
| `intern.zero` | $0 | 0 | 0 |

**觀察：** glm-4.7-flash／gemma-4 比現況 junior DeepSeek **更便宜**；比 Gemini mid **便宜一個數量級（output）**。這是官方 Crew 該換的原因（延遲＋成本）。Kimi／glm-5.2 仍是高價 SKU。

來源：<https://developers.cloudflare.com/workers-ai/models/> 各模型頁 Unit Pricing；<https://developers.cloudflare.com/workers-ai/platform/pricing/> （retrieved_at 2026-08-14）。

---

## 2. 角色對照（官方預設 vs Markets 可選）

原則：

- **官方 Crew 建立／改綁：** 永遠選 **夠用** 的 `@cf/` hosted；沒有 hosted 等價才留 Runware／OpenRouter。
- **Markets／Edit Crew 用戶：** 選 **職級 SKU**（人名＋Credits），不是 model ID。貴的 Kimi／glm-5.2／Gemini 繼續當獨立 Worker。
- **禁止**把所有角色塌成同一個 Cloudflare 模型。
- **禁止**在 intern worker 上加付費 CF binding（會拉高 rate basis，毀掉 0 Credits）。

### 2.1 文書／研究／規劃

| 產品角色 | 現況 worker_id | 現況 binding | **官方預設改綁** | 新／沿用 worker_id | OR／RW fallback |
|----------|----------------|--------------|------------------|-------------------|-----------------|
| 實習生文員 | `clerk.intern.gpt-oss-20b-free` 等 4 名 | OR `:free` $0（部分 + RW 付費） | **不改 intern 為 CF 付費** | 沿用 OR `:free` intern | intern **不要**加 CF paid |
| 初級文員／研究 | `researcher.junior.deepseek-v4-flash` | OR DeepSeek p1 + RW p2 | **新** CF junior | `researcher.junior.glm-4.7-flash`（新）或 `*.gpt-oss-20b` | 若 OR 有同權重再 dual-bind；否則單一 CF |
| 中級作家（官方 PDF／QA／知識） | `writer.mid.gemini-3.5-flash-lite` | **僅 OR Gemini**（asia deny） | **換 Worker，不是給 Gemini 加 CF binding** | `writer.mid.glm-4.7-flash`（新，官方模板改指這裡） | Gemini worker **保留**給用戶自選（geo-fragile、高價） |
| 中級作家（asia-safe 現況） | `writer.mid.deepseek-v4-flash` | OR+RW DeepSeek | 官方改 CF 後此員改為用戶可選／fallback SKU | 沿用 | 同模型 OR↔RW 仍合法 |
| 高級研究 | `researcher.senior.gemini-3.1-pro-preview` | OR Gemini | 官方不用；用戶可選 | 可另加 `researcher.senior.gpt-oss-120b` | Gemini 保留 |
| Planner（平台帳，0 用戶 Credits） | `planner.assistant.deepseek-v4-flash` | OR DeepSeek p1 + RW p2 | **CF glm-4.7-flash 或 gpt-oss-20b 當 p1** | **新** `planner.assistant.glm-4.7-flash` **或** 在 **同一 logical** 才可改 bind。DeepSeek ≠ GLM → **必須新 worker** | 舊 DeepSeek planner 留作 fallback worker（平台帳） |
| 助理 Gemini planner | `planner.assistant.gemini-3.5-flash-lite` | intern.zero 包裝 | 不要當 asia primary | 沿用但 geo deny | — |

**為何不能把 `@cf/zai-org/glm-4.7-flash` 塞進 `writer.mid.gemini-3.5-flash-lite`：** ADR-0008 fallback＝**同一 logical model**。Gemini 與 GLM 是不同模型。官方模板改 `worker_id`，用戶 Quote 走新卡。這是 **換員工**，不是靜默換模。

### 2.2 質檢／審核

| 角色 | 現況 | 官方預設 | 強化 |
|------|------|----------|------|
| 初級質檢 | `quality_inspector.junior.deepseek-v4-flash`（OR+RW，`text.junior`） | 新 `quality_inspector.junior.glm-4.7-flash` | 結構化 checklist；temperature 0.2 |
| 內容安全 | `content_moderator.intern.nemotron-3.5-content-safety-free`（OR free） | 可加 **付費** `content_moderator.junior.llama-guard-3-8b`（CF） | intern 安全員維持 0 Credits；官方 Crew 用 junior Guard，**不要**把 Guard 標 intern |
| 升級質檢 | 無 mid inspector | 僅 FAIL 時再調 `quality_inspector.mid.gpt-oss-20b`（新） | 見 [pdf-and-qc.md](./pdf-and-qc.md) |

### 2.3 開發工程師（用戶可選貴 SKU）

| worker_id | 現況 | CF 等價 | 官方 Crew | Markets |
|-----------|------|---------|-----------|---------|
| `developer.intern.*-free` | OR free | **無 $0 CF** | 不用 | 維持 intern |
| `developer.mid.qwen3-coder-next` | OR $0.18/$0.90 | `@cf/qwen/qwen3-30b-a3b-fp8` **不是**同一 coder 權重 | 官方若需輕量 code → **新** `developer.mid.qwen3-30b-a3b`（承認能力差一檔） | 用戶可繼續選 Next |
| `developer.mid.kimi-k2.7-code` | OR $0.73/$3.50 | `@cf/moonshotai/kimi-k2.7-code` **同家族** | **官方不要選** | **可把 CF 設為 p1**（同 logical `kimi-k2.7-code`）→ 延遲下降、rate basis 取 max(OR, CF) |
| `developer.mid.minimax-m3` | OR+RW | 無 hosted 等價 | 不用 | 沿用 |
| `developer.senior.gpt-5.2-codex` | OR | 無 `@cf/` gpt-5.2 | 不用 | 沿用 |
| （新）`developer.mid.glm-5.2` | — | `@cf/zai-org/glm-5.2` | **官方不要** | 可上架高價 SKU（Paid-plan） |

Kimi 同 logical 加 CF binding 時：CF $0.95/$4.00 **貴於** 現況 OR $0.73/$3.50 → **用戶 Credits 會上調**（ADR-0008 max×2）。必須在 changelog／Markets 文案用職級價格溝通，不可默調。若不想漲價：Kimi **維持 OR-only**，另建 `developer.mid.kimi-k2.7-code-cf` 當不同 SKU（不同 logical_model_id 或不同 worker 包裝同一 CF id）。**建議後者**：用戶看兩名員工「可米（雲端加速）」vs「可米（標準）」，價格誠實。

更乾淨：**同一 logical `kimi-k2.7-code`，bindings CF p1 + OR p2，接受 rate basis 跟 CF。** 產品只露出一個 Kimi 中級開發。本計畫採此，並在 publish 重算 rate card。

### 2.4 影像

| 角色 | 現況 | `@cf/` 等價 | 官方 | 說明 |
|------|------|-------------|------|------|
| 初級平面 | `graphic_designer.junior.seedream-5.0-lite` RW | **無** Seedream `@cf/` | **維持 Runware Seedream** | 官方插圖品質基準；CONTEXT 已鎖 |
| （新）預覽設計師 | — | `flux-1-schnell`（真 hosted） | 可選 preview step，**不可**靜默取代 Seedream | 不同 logical model |
| 中級 Krea | `graphic_designer.mid.krea-2-medium-turbo` | 無 | 沿用 | — |
| 高級 Seedream Pro | `graphic_designer.senior.seedream-5.0-pro` | 無 | 沿用 | — |
| 修圖 | `image_editor.mid.riverflow-2.0-fast` | FLUX.2 klein **Partner** 可編輯 | **維持 Riverflow** 官方 | klein 另 SKU，禁止 silent swap |
| outpaint | `image_extender.utility.runware` | 無等價 | 維持 RW | — |

FLUX schnell 粗估 1024²、4 step：≈ $0.00065／圖 → **~108 Credits／圖**（vs Seedream lite **4000**）。適合草稿；成品圖仍 Seedream。

### 2.5 影片／3D／音樂／語音 — **不改 primary**

無 `@cf/` T2V／I2V（2026-08-14）。維持：

- `animator.mid.seedance-2.0-fast`、`video_generator.junior.seedance-2.0-mini`
- avatar／P-Video／HeyGen／Tripo／Hunyuan／Lyria／Grok STT

文字子步驟（idea-to-video brief、snow 的 kimi vision）見主計畫：brief **可**改 CF；I2V **不可**。

### 2.6 本地工具 — **不改**

`document_assembler.utility.local`、`image_converter`、`video_processor`、`text_normalizer` 等：`worker_kind: local_tool`，`bindings: []`。與推論 provider 無關。

---

## 3. 官方 12 Crew 建議 worker 對照

Markets executable＝12（catalog `2026-08-03-markets-ui-v12`）。**不發明第 13 個 official id。**

| Crew | 現況文字／圖／影 Worker | 改後（官方 picker） |
|------|-------------------------|---------------------|
| `official.structured-pdf-studio` | writer Gemini → Seedream → assembler | **writer.mid.glm-4.7-flash** → Seedream → assembler |
| `official.structured-illustrated-pdf` | 同上（pipeline 實測卻硬打 RW DeepSeek） | 同上；**pipeline 改走 catalog binding** |
| `official.qa-polished-brief-pack` | writer Gemini → QI DeepSeek → assembler | writer glm-4.7-flash → **QI glm-4.7-flash**（可選 Guard 前置）→ assembler |
| `official.research-brief` | researcher DeepSeek → writer Gemini | researcher glm-4.7-flash → writer glm-4.7-flash（兩步仍分開，可用不同 prompt，可同模型） |
| `official.social-post-pack` | 文字+Seedream | 文字 CF；圖 Seedream |
| `official.brand-visual-draft` | 文字+圖 RW | 文字 CF；圖 Seedream／Riverflow 維持 |
| `official.idea-to-video-concept` | RW DeepSeek brief → Seedream → Seedance | **brief／shot plan → CF**；圖+I2V **維持 RW** |
| `official.snow-scene-short` | 內鏈 kimi vision + Seedream + Seedance | vision 可評估 Gemma-4／Llama-4 Scout／Kimi CF；**I2V 維持 Seedance** |
| `official.photo-restyle-size-pack` | Riverflow | 維持 RW |
| `official.mobile-wallpaper-outpaint` | RW outpaint | 維持 |
| `official.document-intelligence` | **純 local** extract | 維持；可選 `ATTACHMENT_TO_MARKDOWN` + `env.AI.toMarkdown`（已有 adapter，flag off） |
| `official.short-video-mux` | local video_processor | 維持 |

---

## 4. Catalog 寫法（additive）

新 worker 範例（官方作家；**不是**改 Gemini 那筆）：

```json
{
  "id": "writer.mid.glm-4.7-flash",
  "logical_model_id": "glm-4.7-flash",
  "model_route": "lm.glm-4.7-flash",
  "tier": "mid",
  "product_tier": null,
  "bindings": [
    {
      "provider": "workers-ai",
      "provider_model_id": "@cf/zai-org/glm-4.7-flash",
      "priority": 1,
      "cost_basis_usd_per_m_prompt": 0.06,
      "cost_basis_usd_per_m_completion": 0.40,
      "cost_basis_source": "cf_workers_ai_pricing_2026-08-14"
    }
  ],
  "rate_card_ids": ["text.glm-4.7-flash.input", "text.glm-4.7-flash.output"],
  "geo_profile": {
    "capability_class": "writer",
    "asia_safe": true,
    "allow_market_tiers": ["asia_primary", "other_known"],
    "deny_countries": [],
    "notes": "Cloudflare-hosted @cf/; no published country denylist; not data residency."
  }
}
```

`plan/worker-catalog.json` 頂層 `providers` 由 `["runware","openrouter"]` 增為含 `"workers-ai"`。

頂層 `rate_cards` 新增 `text.glm-4.7-flash.input/output` 等；**不要**把 glm 塞進 `text.mid.*`（那張卡仍綁 Gemini $2.50 output，會讓 CF writer 被超收）。

---

## 5. 何時保留 OpenRouter fallback

| 條件 | 做 |
|------|----|
| 同一 logical／同權重在 OR 或 RW 有 id | dual-bind；priority：workers-ai＝1，OR/RW＝2+ |
| 僅 CF 有（glm-4.7-flash） | 單綁 CF；容量 429 → fail closed／requote，**禁止**改打 DeepSeek |
| intern $0 | **只** OR `:free`（或未來真 $0）；CF 當獨立 junior |
| 影片／3D／avatar | 不綁 workers-ai |
| Gemini 用戶自選 SKU | 維持 OR；asia_primary deny |

同模型 fallback 耗盡且為 region/capacity → `WORKER_GEO_UNAVAILABLE`／`PROVIDER_EXECUTE_FAILED`（ADR-0008／0015）。
