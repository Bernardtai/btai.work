# Cloudflare-hosted `@cf/` 模型：geo、授權、DLS

> 研究日：2026-08-14（`retrieved_at` 皆為本日）  
> 範圍：Workers AI **Cloudflare-hosted**（`@cf/author/model`）vs AI Gateway 第三方／Partner  
> 主計畫：[changeworker.md](./changeworker.md)

---

## 1. 兩本目錄（不可混）

| 目錄 | 識別 | 本計畫「無 geo-block」含義 | 第三方 geo |
|------|------|---------------------------|-----------|
| Workers AI hosted | `@cf/author/model`，模型頁標 **Cloudflare-hosted** | 推論跑在 Cloudflare edge GPU；文件**沒有**公布 per-country denylist | 不適用（非 partner 推論） |
| AI Gateway 第三方 | `google/veo-3.1`、`alibaba/wan-2.7-i2v`、`openai/gpt-5.5` 等（**無** `@cf/`） | **不是** edge default | **會**繼承 partner 地區政策（region-403 仍可能） |
| Hosted + Partner 標籤 | 例 `@cf/black-forest-labs/flux-2-klein-4b`（Cloudflare-hosted **且** Partner） | 走 Workers AI API，但是 **BFL partner 路徑** | 可能繼承 partner ToS／地區；**不可**當成「純 edge、無 partner geo」 |

一手來源：

- 模型目錄：<https://developers.cloudflare.com/workers-ai/models/> （retrieved_at 2026-08-14）
- 定價：<https://developers.cloudflare.com/workers-ai/platform/pricing/> （頁面 Last updated Aug 7, 2026；retrieved_at 2026-08-14）
- AI Gateway REST／binding：<https://developers.cloudflare.com/ai-gateway/usage/rest-api/>、<https://developers.cloudflare.com/ai-gateway/usage/worker-binding-methods/> （retrieved_at 2026-08-14）
- Unified catalog changelog：<https://developers.cloudflare.com/changelog/post/2026-08-07-workers-ai-unified-billing/> （2026-08-07）

**產品規則：** 官方 Crew 預設只把 **純 Cloudflare-hosted、無 Partner 標籤** 的 `@cf/` 當「無 geo-block」候選。Partner `@cf/`（FLUX.2 klein／dev、Leonardo phoenix、Deepgram）可當加速選項，但 **geo_profile 不得標 `all_location_guaranteed`**。

---

## 2. 「無 geo-block」≠ 資料落地

Workers AI **不支援 Regional Services**：

| 產品 | Geo Key Manager | Regional Services | Customer Metadata Boundary |
|------|-----------------|-------------------|----------------------------|
| Workers AI | ⚫️ N/A | **✘ 不相容** | ✅ |
| AI Gateway | ✘ | ✘ | 🚧（log jurisdiction 限制） |
| Vectorize | ⚫️ | ✘ | ✘ |

來源：<https://developers.cloudflare.com/data-localization/compatibility/> （retrieved_at 2026-08-14；Developer Platform 表）。

Regional Services 只限制 **Workers 執行位置**，且 **不延伸到 outgoing subrequests**（<https://developers.cloudflare.com/data-localization/how-to/workers/>，retrieved_at 2026-08-14）。即使把 API Worker 區域化，`env.AI.run()` 推論位置仍由 Cloudflare 排程，**不是**用戶國家。

既有研究對齊：`plan/enhncement/geo-aware-assistant/07-study-guides/cloudflare-geo-routing.md`（四維正交：user country ≠ colo ≠ residency ≠ provider eligibility）。

ADR-0015 的 `request.cf.country` 仍只用於 **OpenRouter／partner 地區資格**。對純 `@cf/` hosted，Phase 1 建議 `geo_profile.asia_safe: true`、`deny_countries: []`，但 **禁止**文案宣稱「資料在用戶國家處理」。

---

## 3. Cloudflare 有沒有公布 per-country block？

**誠實結論：沒有。** 2026-08-14 對 Workers AI 模型頁、pricing、errors、changelog 搜尋，**找不到** `@cf/openai/gpt-oss-20b`、Gemma、GLM、Llama、Kimi、FLUX.1 schnell 的國家／地區 allowlist。

文件實際寫的限制是：

1. **帳號方案**：`@cf/moonshotai/kimi-k2.6`、`kimi-k2.7-code`、`@cf/zai-org/glm-5.2` 需 Workers Paid 或 AI Gateway prepaid credits；Free plan 回 HTTP 403 **internal error 5035**（不是用戶國 geo-403）。  
   來源：<https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/> ；pricing 頁 Note。
2. **容量**：429 / 3040 Out of Capacity（同上 changelog）。
3. **授權／ToS**：Llama、Gemma、BFL 各自 LICENSE／ToS（見下表）。這是 **商業使用授權**，不是 Cloudflare 國家封鎖。
4. **第三方／Partner**：AI Gateway 打 OpenAI／Google／Veo 等，仍可能 `unsupported_country_region_territory`（社群案例：Worker colo=HKG 打 OpenAI）。**這不適用於純 `@cf/` hosted GPU。**

因此本計畫對 gpt-oss / Gemma / GLM / Qwen / Llama 4 Scout / Kimi（hosted）的 geo 判定是：

> **未見 Cloudflare 公布的國家封鎖。** 視為 `global_unspecified` processing；產品 gate 預設放行（asia_primary 與 other_known）。**不是**「保證落地」。授權風險另列。

---

## 4. 具名模型核對（2026-08-14）

圖例：Hosted＝Cloudflare-hosted；Partner＝模型頁 Partner 標籤；Paid-plan＝需 Workers Paid／prepaid。

| `@cf/` id | 標籤 | 輸入 | Vision | Ctx | 單價（官方） | 國家封鎖（CF 文件） | 授權／注意 |
|-----------|------|------|--------|-----|--------------|---------------------|-----------|
| `@cf/openai/gpt-oss-20b` | Hosted, tools, reasoning | **text** | 否 | 128k | $0.20 / $0.30 per M in/out | **未公布** | OpenAI open-weight；CF 帳號即可。**不是** intern $0 |
| `@cf/openai/gpt-oss-120b` | Hosted, tools, reasoning | **text** | 否 | 128k | $0.35 / $0.75 | **未公布** | 同上；較重 reasoning |
| `@cf/google/gemma-4-26b-a4b-it` | Hosted, tools, reasoning, **Vision** | **text + image** | **是** | 256k | $0.10 / $0.30 | **未公布** | [Gemma 4 license](https://ai.google.dev/gemma/docs/gemma_4_license)；Free plan 可用 |
| `@cf/google/gemma-3-12b-it` | Hosted, LoRA, **Deprecated** 2026-05-30 | text + image | 是 | 80k（頁面） | $0.35 / $0.56 | **未公布** | **勿新綁**；僅過渡 |
| `@cf/google/gemma-7b-it` | Hosted, LoRA, Deprecated, Beta | text | 否 | — | — | **未公布** | **勿新綁** |
| `@cf/aisingapore/gemma-sea-lion-v4-27b-it` | Hosted | text | 否 | — | 見模型頁 | **未公布** | SEA 語系；非官方預設（另 SKU） |
| `@cf/zai-org/glm-4.7-flash` | Hosted, tools, reasoning | **text** | 否 | 131,072 | $0.06 / $0.40 | **未公布** | Free plan 可用；**官方 writer／inspector 首選** |
| `@cf/zai-org/glm-5.2` | Hosted, tools, reasoning | **text** | 否 | 262,144 | $1.40 / $4.40 / cache $0.26 | **未公布** | **Paid-plan**；coding flagship；**官方預設不要用**（貴） |
| `@cf/qwen/qwen3-30b-a3b-fp8` | Hosted | **text** | 否 | 見 pricing | $0.051 / $0.335 | **未公布** | 便宜 intern-adjacent **付費** junior |
| `@cf/meta/llama-4-scout-17b-16e-instruct` | Hosted, batch, tools, **Vision** | **text + image** | **是** | 131k | $0.27 / $0.85 | **未公布** | [Llama 4 LICENSE](https://github.com/meta-llama/llama-models/blob/main/models/llama4/LICENSE)；商業使用須遵守 Meta 條款 |
| `@cf/moonshotai/kimi-k2.6` | Hosted, tools, reasoning, **Vision** | **text + image** | **是** | 262,144 | $0.95 / $4.00 / cache $0.16 | **未公布** | **Paid-plan**；[HF LICENSE](https://huggingface.co/moonshotai/Kimi-K2.6/blob/main/LICENSE)；**用戶可選貴 SKU**，非官方預設 |
| `@cf/moonshotai/kimi-k2.7-code` | Hosted, tools, reasoning, **Vision** | **text + image** | **是** | 262,144 | $0.95 / $4.00 / cache $0.19 | **未公布** | **Paid-plan**；developer SKU |
| `@cf/meta/llama-guard-3-8b` | Hosted, LoRA | **text**（安全分類） | 否 | 131,072 | $0.48 / $0.03 | **未公布** | Llama 授權；QC 安全閘 |
| `@cf/black-forest-labs/flux-1-schnell` | Hosted（**無** Partner） | text→image | — | — | $0.000053 / 512² tile + $0.00011 / step | **未公布** | [BFL ToS](https://bfl.ai/legal/terms-of-service)；**最接近「真 edge T2I」** |
| `@cf/black-forest-labs/flux-2-klein-4b` | Hosted **+ Partner** | T2I／編輯 | — | — | $0.000059 in / $0.000287 out per 512² tile | **未保證** | Partner；預覽用，勿當無 geo |
| `@cf/black-forest-labs/flux-2-klein-9b` | Hosted **+ Partner** | T2I／編輯 | — | — | $0.015 first MP + $0.002 subsequent | **未保證** | Partner |
| `@cf/black-forest-labs/flux-2-dev` | Hosted **+ Partner** | T2I + multi-ref | — | — | per-tile per-step | **未保證** | Partner |
| `@cf/leonardo/phoenix-1.0`、`lucid-origin` | Hosted **+ Partner** | T2I | — | — | 見模型頁 | **未保證** | 非本計畫預設 |
| Deepgram `nova-3` / `flux` ASR、`aura` TTS | Hosted **+ Partner** | audio | — | — | 見模型頁 | **未保證** | STT／TTS 另案；勿當文字 default |

模型頁 URL 模式：`https://developers.cloudflare.com/workers-ai/models/{slug}/`（retrieved_at 2026-08-14）。

**T2V／I2V：** 2026-08-14 目錄 **沒有** Cloudflare-hosted `@cf/` 文生影片／圖生影片。Veo／Wan 屬第三方 catalog。**影片維持 Runware primary**（Seedance）。

---

## 5. 與 ADR-0015 的接縫

現況 seed（`worker/src/geo/seed-policy.ts`，`GEO_POLICY_VERSION=asia_primary.v2.2026-08-04`）：

- `ASIA_PRIMARY_LOGICAL_MODEL_DENY` / `ASIA_PRIMARY_MODEL_ID_DENY` 含 **`gemini`**。
- Gate B stub 預設通過（OpenRouter／Runware 帳號）。
- Quote 後僅同 logical model 下一 binding；否則 `WORKER_GEO_UNAVAILABLE` + `NEEDS_REQUOTE`。

**本計畫不改 ADR-0015 不變式。** 新增：

| Binding | asia_primary | 備註 |
|---------|--------------|------|
| `@cf/` 純 hosted（gpt-oss、glm-4.7-flash、gemma-4、qwen3、llama-4-scout、llama-guard、flux-1-schnell） | **eligible** | 從 denylist 排除（它們不含 `gemini` substring） |
| `@cf/google/gemma-*` | **eligible** | seed denylist 是 `gemini` 不是 `gemma`；仍建議 `geo_profile.notes` 寫明「Gemma ≠ Gemini geo」 |
| OpenRouter `google/gemini-*` | **deny**（現況） | 官方 Crew **不要再當 primary** |
| AI Gateway `google/veo-*` 等 | 繼承 partner | 非本計畫 default |
| Partner `@cf/` FLUX.2 klein | 先 **eligible + 標 partner** | 若 live 出現 partner 403 → 當 region-block，同模型下一 binding 或 `WORKER_GEO_UNAVAILABLE`；**禁止**改打 Seedream（不同 logical model） |

`@cf/google/gemma-*` 的 `provider_model_id` 不含 `gemini`，現行 substring denylist **不會誤傷**。仍應在 catalog `geo_profile.notes` 寫清楚，避免之後有人把 deny 擴成 `google/`。

---

## 6. 授權（商業使用，非 geo）

Legal 上線前複核（本檔不取代法務）：

| 家族 | 風險 | 官方 Crew 預設 |
|------|------|----------------|
| gpt-oss（OpenAI open-weight via CF） | Apache-2.0 類開放權重；CF 代管推論 | 可用 intern-adjacent **付費** junior／planner |
| Gemma 4 | Google Gemma 授權（禁止某些使用、須遵守使用限制） | 可用；intern **不可**把 CF 付費價標 0 Credits |
| GLM（Zhipu／Z.ai） | 模型頁未另列限制（仍須 Z.ai 條款） | glm-4.7-flash 預設；glm-5.2 僅高價 SKU |
| Llama 4 Scout / Llama Guard | Meta Llama license（日活／商用門檻） | Scout＝vision mid 可選；Guard＝QC 安全閘。若 Meta 條款不適我司規模 → 改 glm-4.7-flash 做 inspector |
| Kimi | Moonshot LICENSE | 用戶可選 SKU |
| FLUX | BFL ToS | schnell＝預覽／便宜圖；成品圖仍以 Seedream 為官方品質 |

---

## 7. 實測缺口（實作階段必做）

文件無法代替 probe。上線前對 TW／HK／SG／US／`unknown`（無 `cf.country`）打：

- `@cf/openai/gpt-oss-20b`
- `@cf/zai-org/glm-4.7-flash`
- `@cf/google/gemma-4-26b-a4b-it`（含一張圖）
- `@cf/black-forest-labs/flux-1-schnell`
- （對照）`@cf/black-forest-labs/flux-2-klein-4b` 是否出現 partner 403

記錄 `colo`、latency、error code。失敗不得跨 logical model 靜默換模。

**HK 文字＋schnell：** 已做（2026-08-14）→ [hk-model-probe.md](./hk-model-probe.md)。仍缺：TW／SG／US／`unknown`；Gemma-4 帶圖；klein multipart 對照。

---

## 8. Hong Kong live probe（2026-08-14）

完整表與方法：[hk-model-probe.md](./hk-model-probe.md)。

從香港住宅網（`cdn-cgi/trace`：`loc=HK` `colo=HKG`）打 Workers AI REST：

- **推薦 `@cf/` hosted 文字模型全部 USABLE**（含 glm-4.7-flash、gpt-oss-20b／120b、gemma-4-26b-a4b-it、qwen3-30b-a3b-fp8、llama-4-scout、kimi-k2.6／kimi-k2.7-code、glm-5.2、granite-4.0-h-micro、llama-3.2-3b、llama-3.1-8b-fp8-fast、nemotron-3-120b、llama-guard-3-8b）。**GEO_BLOCK = 0。**
- `flux-1-schnell` **USABLE**（1 step）。`flux-2-klein-4b` **未完整探測**（schema 要求 `multipart`，400／5006；**不是** partner geo-403）。
- Deprecated `gemma-3-12b-it`：403／5018 帳號不允許（非 geo）。`gemma-7b-it`：400／7000 無路由。
- 本帳已能跑文件標 Paid-plan 的 Kimi／glm-5.2（未見 5035）。Free plan 限制仍可能存在。
- 官方 Crew Cloudflare-first **在 HK 可走**。成品圖／I2V 仍 Runware；intern $0 仍 OpenRouter `:free`。

此節只補 live 證據，不改變 §1–6 的 geo／DLS／授權結論。
