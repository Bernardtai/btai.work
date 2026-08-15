# 香港 live probe：Cloudflare-hosted `@cf/` 模型

> `retrieved_at`：2026-08-14  
> 性質：**內部授權探測**（本帳號 × Workers AI catalog；本機香港出口）  
> 主計畫：[changeworker.md](./changeworker.md) · geo 核對：[geo-hosted-models.md](./geo-hosted-models.md)

**結論（一句）：** 從香港住宅網打 REST，**推薦的純 Cloudflare-hosted 文字模型全部 USABLE，未見 geo-block。** 官方 Crew Cloudflare-first 在 HK **可走**。影片／成品圖仍要 Runware；intern $0 仍要 OpenRouter `:free`。

---

## 1. 方法

| 項目 | 實際做法 |
|------|----------|
| 協定 | `POST https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{@cf/…}` |
| 出口 | **本機（香港）**，不是 CI／美東 runner |
| 並行 | 序列（避免 429）；timeout 45s／模型 |
| 文字 body | `{ "messages": [{"role":"user","content":"Reply with exactly: OK"}], "max_tokens": 16 }` |
| Guard | 同上 messages（安全分類） |
| 圖 | `flux-1-schnell`：`prompt` + `steps: 1`（`num_steps` 先 400，改 `steps` 後成功） |
| 影片 | **未打** Veo／Wan（貴；見 §6） |

分類（本檔）：

| class | 定義 |
|-------|------|
| **USABLE** | HTTP 200 + 非空 `result`（含 `choices[].message.content` 或 `reasoning_content`，或圖的 base64） |
| **GEO_BLOCK** | 403／文案含 region／country／territory |
| **PAID_REQUIRED** | 402／403 指 Workers Paid／billing／error **5035** |
| **AUTH** | 401／403 **token** 無權 |
| **DENIED** | 403 帳號不允許該模型（非 token、非 geo）；本探測僅 deprecated Gemma |
| **SCHEMA** | 400 請求 schema |
| **SKIPPED** | 成本／multipart／無路由／第三方影片 |

**注意：** 部分 reasoning 模型在 `max_tokens: 16` 時把額度花在 `reasoning_content`，`content` 可能為空。仍計 USABLE（有非空輸出）。正式 adapter 應給足夠 `max_tokens`。

---

## 2. 探測來源

| | |
|--|--|
| Cloudflare `cdn-cgi/trace` | `loc=HK`，`colo=HKG`，`warp=off` |
| ipinfo | 國家 **HK**，城市 **Sha Tin**，AS＝HKBN |
| 帳號 | Workers 帳號 id **末 4 碼 `3a3f`**（完整 id 不寫入） |
| 探測時刻 | 2026-08-14 下午（HKT） |

未寫完整公網 IP。

### 憑證（勿把 token 寫進 repo）

| 來源 | Workers AI `/ai/run` |
|------|----------------------|
| 專案 `.env` 的 `CLOUDFLARE_API_TOKEN` | token **有效**（`/user/tokens/verify`＝200），可列 Workers scripts；**沒有** Workers AI 權限 → `/ai/run` **401** `Authentication error` code **10000** |
| `npx wrangler whoami`（**不**設 `CLOUDFLARE_API_TOKEN`） | OAuth，scope 含 **`ai (write)`** → 本探測實際使用 |

若只見 401／10000：到 [API Tokens](https://dash.cloudflare.com/profile/api-tokens) 建 token，權限至少 **Account → Workers AI → Edit**，再 `export CLOUDFLARE_API_TOKEN=…`（或 `npx wrangler login`）。**不要**用現有部署用 token 硬試。本探測在確認 OAuth 可跑之後即停止對無 AI 權限的 token 重試。

---

## 3. 結果表

`latency_ms`＝本機到 `api.cloudflare.com` 的 round-trip（含 GPU）。snippet 已去掉 token／長 base64。

### 3.1 文字（含 Guard）

| `@cf/` id | HTTP | latency | class | 備註／snippet |
|-----------|------|---------|-------|----------------|
| `@cf/openai/gpt-oss-20b` | 200 | 1114 ms | **USABLE** | chat.completion；短 `max_tokens` 時輸出在 `reasoning_content` |
| `@cf/openai/gpt-oss-120b` | 200 | 722 ms | **USABLE** | 同上 |
| `@cf/google/gemma-4-26b-a4b-it` | 200 | 3696 ms | **USABLE** | 本批文字最慢；官方 vision writer 候選 |
| `@cf/google/gemma-3-12b-it` | 403 | 113 ms | **DENIED** | Deprecated。`Account … is not allowed to access @cf/google/gemma-3-12b-it`（**5018**）。**不是** geo、**不是** token 失效 |
| `@cf/google/gemma-7b-it` | 400 | 86 ms | **SKIPPED** | `No route for that URI`（**7000**）— catalog 已無此路徑 |
| `@cf/aisingapore/gemma-sea-lion-v4-27b-it` | 200 | 445 ms | **USABLE** | 回 `OK`；非官方預設 |
| `@cf/zai-org/glm-4.7-flash` | 200 | 691 ms | **USABLE** | **官方 writer／QI／planner 首選** |
| `@cf/zai-org/glm-5.2` | 200 | 914 ms | **USABLE** | 文件標 Paid-plan；**本付費帳可用**。未觸發 5035。官方預設仍不要用（貴） |
| `@cf/qwen/qwen3-30b-a3b-fp8` | 200 | 476 ms | **USABLE** | junior 候選 |
| `@cf/meta/llama-4-scout-17b-16e-instruct` | 200 | 1167 ms | **USABLE** | 回 `OK`；vision 備選 |
| `@cf/moonshotai/kimi-k2.6` | 200 | 1533 ms | **USABLE** | Paid-plan；本帳可用。用戶 SKU，非官方預設 |
| `@cf/moonshotai/kimi-k2.7-code` | 200 | 1075 ms | **USABLE** | 同上 |
| `@cf/ibm-granite/granite-4.0-h-micro` | 200 | 526 ms | **USABLE** | 回 `OK` |
| `@cf/meta/llama-3.2-3b-instruct` | 200 | 375 ms | **USABLE** | 回 `OK`；本批最快文字 |
| `@cf/meta/llama-3.1-8b-instruct-fp8-fast` | 200 | 585 ms | **USABLE** | 回 `OK` |
| `@cf/nvidia/nemotron-3-120b-a12b` | 200 | 860 ms | **USABLE** | 大 MoE；非官方預設 |
| `@cf/meta/llama-guard-3-8b` | 200 | 420 ms | **USABLE** | 回 `safe`；QC 安全閘 |

### 3.2 影像

| `@cf/` id | HTTP | latency | class | 備註／snippet |
|-----------|------|---------|-------|----------------|
| `@cf/black-forest-labs/flux-1-schnell` | 200 | 2104 ms | **USABLE** | 1 step；`result.image` base64（len≈197k）。純 hosted、非 Partner |
| `@cf/black-forest-labs/flux-2-klein-4b` | 400 | 699 ms | **SKIPPED** | `required properties at '/' are 'multipart'`（**5006**）。schema 強制 `multipart`；**未做** multipart／貴價跑。**不是** partner geo-403 |

### 3.3 影片（第三方 catalog，非 `@cf/` hosted）

| 模型 | class | 原因 |
|------|-------|------|
| `google/veo-*`、`alibaba/wan-*` 等 | **SKIPPED** | 非 Cloudflare-hosted；預設貴。本探測不打第三方影片 |

---

## 4. 統計

| class | 數量 |
|-------|------|
| USABLE | 17（文字 16 + schnell 1） |
| GEO_BLOCK | **0** |
| PAID_REQUIRED | **0**（本帳已能跑 glm-5.2／Kimi；Free plan 仍可能 5035） |
| AUTH（token） | 0（OAuth）；`.env` token 若拿來打 AI → 401／10000 |
| DENIED | 1（deprecated `gemma-3-12b-it`） |
| SKIPPED | 3（`gemma-7b-it` 無路由；klein multipart；Veo／Wan） |

**沒有**任何推薦 `@cf/` hosted 文字模型因「你的地區」被拒。

---

## 5. 對官方 Crew：Cloudflare-first（香港）

從 HK 出口，**可以**把官方文字步驟的 priority 1 設為 `workers-ai`：

| 角色 | 香港實測 | 建議 |
|------|----------|------|
| 寫手／研究／QI／Planner | `glm-4.7-flash` **USABLE**（691 ms） | **官方預設** |
| Vision 寫手 | `gemma-4-26b-a4b-it` **USABLE**（3.7 s） | 需看圖時 |
| Vision 備選 | `llama-4-scout-17b-16e-instruct` **USABLE** | Llama 授權另核 |
| Junior 文字 | `qwen3-30b-a3b-fp8`、`gpt-oss-20b` **USABLE** | intern **不可**綁付費 CF |
| QC Guard | `llama-guard-3-8b` **USABLE** | 可選前置 |
| 用戶貴 SKU | `kimi-*`、`glm-5.2` **USABLE**（本付費帳） | 官方模板不要選 |
| 預覽圖 | `flux-1-schnell` **USABLE** | 草稿 SKU；**不可**靜默取代 Seedream |
| Deprecated Gemma 3／7b | DENIED／無路由 | **勿新綁**（與 mapping 檔一致） |

Geo 文件「未公布 per-country block」與本次 HK live **一致**。這仍 **不是** 資料落地（Workers AI 不支援 Regional Services）。

---

## 6. 仍須 OpenRouter／Runware

Cloudflare-first **不能**覆蓋這些（與 [changeworker.md](./changeworker.md) 相同，HK probe **沒有推翻**）：

| 需求 | 為何仍要 OR／RW |
|------|-----------------|
| 官方成品插圖／壁紙 | **Runware Seedream**（無 Seedream `@cf/`） |
| 修圖／outpaint | **Riverflow**／RW；klein 非官方 default 且 multipart 未探 |
| I2V／T2V | **無** hosted `@cf/` 影片；**Seedance／Runware**。Veo／Wan 本次 skipped |
| intern 0 Credits | `@cf/` 皆付費；維持 OpenRouter `:free` |
| Gemini 用戶 SKU | 維持 OR；`asia_primary` 仍 deny `gemini` |
| CF 429／容量 | 同 logical model 才 fallback OR／RW；禁止換模 |

---

## 7. 尚未探測

- TW／SG／US／`unknown` egress（geo 檔 §7）
- Gemma-4 **帶圖** vision（本次僅 text）
- `flux-2-klein-4b` multipart 便宜跑（若之後要對照 partner 403）
- 第三方影片的一次 cheap check
- Free-plan 帳號是否對 Kimi／glm-5.2 回 5035（本帳已付費，無法在此重現）
