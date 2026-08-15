# 決策稿：階段 × Cloudflare Workers AI 模型

> 給 Bernard 核准／駁回列。**本檔不改 code、不改 wrangler 生產旗標、不改 planner／execute。**  
> 日期：2026-08-15（Grill 列已於同日改寫）  
> **Grill 拍板 SSOT：** [`grill-final-approach.md`](./grill-final-approach.md)（多輪一題／回合、全球預設 glm 思考關；**不要**用本檔舊「Granite 主選」）。  
> 架構前提（不重開）：Grill 小而快 → TypeScript 編譯器鎖骨架 → 可選 draft 填短 prompt → 執行文字 CF-first；圖／I2V 仍 Runware；QI 與 writer **分開呼叫**。  
> 證據：CF 模型目錄／定價／JSON Mode（retrieved 2026-08-15）＋ repo `[hk-model-probe.md](./hk-model-probe.md)`、`[geo-hosted-models.md](./geo-hosted-models.md)`、`[model-tier-mapping.md](./model-tier-mapping.md)`、`[final-approach.md](./final-approach.md)`、`[implementation-status.md](./implementation-status.md)`。

---

## 背景與已拍板原則（短）

1. **Worker = 角色 + 單一 logical model + 多 provider bindings**（ADR-0008）。官方文字 primary = Cloudflare-hosted `@cf/`。**禁止**執行期跨 logical model 靜默換模。
2. **速度策略不是「全域關思考」。** Cloudflare **沒有**獨立 thinking budget：`max_tokens` 與 reasoning **共用**。短任務關思考、難任務開思考、中間用 TypeScript。現況 `workers-ai.ts` **對所有 CF 呼叫**寫死 `chat_template_kwargs.enable_thinking: false` + `reasoning_effort: 'low'`——這是過渡止血，**不是**目標架構。
3. **Grill** = **每回合**單題＋options＋brief patch，**重複問到** brief 齊＋confirm CTA（不是全程只問一題）。低上下文、要快回。訪談腳本（欄位順序、附件閘門）＝TS。**Brief 編譯／官方 Crew 挑選／step 拓撲／assembler 設定 = TypeScript，零 LLM。** 可選 draft 只在骨架鎖定後填短 worker prompt。
4. **不要**一顆巨型 thinking 模型打天下。**不要**發明 worker；server 鎖 `worker_ref`。JSON 用 **per-worker 小殼**（DocumentIR／ledger／checklist／`posts[]`），不是百科全書 schema。
5. **JSON Mode 官方名單不含** `@cf/zai-org/glm-4.7-flash`（見風險）。CF adapter 刻意不設 `response_format=json_object`，靠 prompt + `extractJsonObject`。
6. **生產 catalog drift：** repo seed 已有 `writer/researcher/QI/planner.*.glm-4.7-flash`（`CATALOG_VERSION=2026-08-14-workers-ai-glm-v1`），但 2026-08-15 production `post-production-test` Stage A/B **FAIL**（glm 不在 published allowlist → draft 落到 DeepSeek；Quote `WORKER_REF_UNKNOWN`）。這是 **Admin republish**，不是換模型能修。
7. **HK：** 2026-08-14 住宅網 `loc=HK` `colo=HKG`：推薦 `@cf/` 文字 **全部 USABLE，GEO_BLOCK=0**。**不是**資料落地（Workers AI ✘ Regional Services）。TW／SG／US egress 未探。
8. 用戶只見職級／人名／Credits，**永不**露 `@cf/` id。intern 0 Credits **禁止**綁付費 `@cf/`。

---

## Cloudflare 可用模型盤點表

範圍：Workers AI **Cloudflare-hosted**（`@cf/`），加上 catalog／ingest 會碰到的 embeddings／vision。**不含** AI Gateway 第三方（Veo／Wan／OpenAI hosted）。Partner `@cf/`（FLUX.2 klein、Leonardo、Deepgram）標明，官方成品不用。

延遲＝HK probe 短 `max_tokens:16` 的 RTT（含 GPU），**不是 SLA**。推理模型在短預算下可能把 token 花在 `reasoning_content`。

圖例：適配 **Grill**／**Draft**／**Writer**／**QI**／**Vision**／**Skip**（官方勿用或非本階段）。

| `@cf/` id | 級距 | Thinking | Ctx | JSON／tools | Vision | Asia／HK | CF 價 $/M in／out | HK 延遲 | 適配 |
|-----------|------|----------|-----|-------------|--------|----------|-------------------|---------|------|
| `@cf/ibm-granite/granite-4.0-h-micro` | 小 instruct、無 reasoning 標籤 | **無**（文件未標 Reasoning） | 131k | tools；**不在** JSON Mode 名單 | 否 | 未公布國封鎖；HK **526 ms USABLE** | **0.017／0.11**（pricing 頁 0.112 out） | 526 ms | **Grill 實驗候選**（fixture 後）；**不是**全球預設。IBM：3B、非英語可能弱。CF **無** tiny／small |
| `@cf/meta/llama-3.2-3b-instruct` | 3B 最小 | 無 | 80k | 無 tools 標籤；不在 JSON Mode 名單 | 否 | HK **375 ms** 本批最快 | 0.051／0.34 | 375 ms | 太小；zh-TW 分類未證。**勿官方 Grill／writer** |
| `@cf/meta/llama-3.1-8b-instruct-fp8`／`-fast` | 8B 快變體 | 無 | fast≈60k（AI Search）；fp8 見頁 | **JSON Mode 名單有** `…-fast`（社群質疑 schema 無 `response_format`） | 否 | HK fp8-fast **585 ms** | fp8 **0.152／0.287**；`-fast` 單價本次未完整抓到 | 585 ms | Grill **備選**（若要押官方 JSON Mode 名單）。基礎 `llama-3.1-8b-instruct` **Deprecated 2026-05-30，勿新綁** |
| `@cf/qwen/qwen3-30b-a3b-fp8` | MoE 30B／活 3B | **有** | 32,768 | tools；不在 JSON Mode 名單 | 否 | HK **476 ms** | 0.051／0.34 | 476 ms | junior 文字／便宜 reasoning；Grill 若開 thinking 會燒共用 `max_tokens` |
| `@cf/zai-org/glm-4.7-flash` | 多語 flash（官方預設） | **有**（預設開；CF 宣稱可用 `enable_thinking`） | 131,072 | tools；**不在** JSON Mode 名單 | 否 | HK **691 ms**；Free plan 可用 | **0.06／0.40** | 691 ms | **Writer／researcher／可選 draft 主選**；Grill 可共用但非最快 |
| `@cf/openai/gpt-oss-20b` | 20B reasoning | **有** | 128k | tools | 否 | HK **1114 ms**；短預算輸出在 reasoning | 0.20／0.30 | 1114 ms | QI **FAIL escalate**；**不是** intern（付費） |
| `@cf/openai/gpt-oss-120b` | 120B reasoning | **有** | 128k | tools | 否 | HK 722 ms（短 OK） | 0.35／0.75 | 722 ms | 用戶貴 SKU；官方不要 |
| `@cf/google/gemma-4-26b-a4b-it` | MoE 26B／活 4B | **有**（built-in thinking） | 256k | tools | **是** | HK 文字 **3696 ms**；**帶圖未探** | 0.10／0.30 | 3.7 s | **官方 vision／OCR 候選**；勿當 Grill |
| `@cf/meta/llama-4-scout-17b-16e-instruct` | 17B×16e | 無 Reasoning 標籤 | 131k | tools | **是** | HK **1167 ms** | 0.27／0.85 | 1167 ms | vision 備選；Llama 授權法務 |
| `@cf/meta/llama-guard-3-8b` | 8B 安全分類 | 無 | 131k | 專用 safe／unsafe | 否 | HK **420 ms** 回 `safe` | 0.48／0.03 | 420 ms | QC **前置安全閘**；不是 Grill／writer |
| `@cf/moonshotai/kimi-k2.6` | 1T frontier | **有** | 262k | tools＋structured（行銷） | **是** | HK 1533 ms；**Paid-plan** | 0.95／4.00（cache 0.16） | 1533 ms | 用戶貴 SKU |
| `@cf/moonshotai/kimi-k2.7-code` | 同上 coding | **有** | 262k | tools | **是** | HK 1075 ms；Paid-plan | 0.95／4.00（cache 0.19） | 1075 ms | Markets 開發；官方不要 |
| `@cf/moonshotai/kimi-k2.5` | 舊版 | 有 | 256k | — | 是 | **Deprecated → 2026-05-30 alias k2.6（更貴）** | 0.60／3.00 | — | **勿新綁** |
| `@cf/zai-org/glm-5.2` | flagship coding | **有** | 262k（文件稱可到 1M，CF 先 262k） | tools | 否 | HK 914 ms；**Paid-plan** | 1.40／4.40（cache 0.26） | 914 ms | 官方不要 |
| `@cf/nvidia/nemotron-3-120b-a12b` | MoE 120B／活 12B | **有** | 見頁 | tools | 否 | HK 860 ms | 0.50／1.50 | 860 ms | 官方不要 |
| `@cf/aisingapore/gemma-sea-lion-v4-27b-it` | SEA 語系 | 無標 | — | — | 否 | HK 445 ms | 0.351／0.555 | 445 ms | 非官方預設 |
| `@cf/google/gemma-3-12b-it` | 舊 vision | — | — | — | 是 | HK **403／5018 DENIED** | — | — | **Deprecated，勿綁** |
| `@cf/google/gemma-7b-it` | 舊 | — | — | — | 否 | HK **400／7000 無路由** | — | — | **勿綁** |
| `@cf/deepseek-ai/deepseek-r1-distill-qwen-32b` | 32B distill R1 | **有** | 80k | **在** JSON Mode 名單 | 否 | 未進 HK 推薦表 | 0.50／4.88 | — | 貴＋純 reasoning；**勿 Grill** |
| `@cf/qwen/qwq-32b` | Qwen reasoning | **有** | 見頁 | `guided_json` 在 schema | 否 | 未探 | 見頁 | — | 官方不要 |
| `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | 70B | 無 Reasoning 標籤 | 24k | tools；**在** JSON Mode 名單 | 否 | 未探 | 0.29／2.25 | — | 貴、ctx 小；官方不要 |
| `@cf/mistral/mistral-small-3.1-24b-instruct` | 24B | 無 | 見頁 | tools | 文件稱 vision | 未探 | 見頁 | — | 非本階段 |
| `@cf/meta/llama-3.2-11b-vision-instruct` | 舊 vision | — | — | JSON Mode 名單有；schema 爭議 | 是 | **未 catalog、未 HK probe** | — | — | 勿新綁；官方 vision 用 Gemma-4 |
| Embeddings：`bge-*`、`embeddinggemma-300m`、`qwen3-embedding-0.6b` | 向量 | — | 短 | — | 否 | hosted | 見 pricing | — | **本產品無 RAG 主路徑**；Skip |
| `@cf/facebook/detr-resnet-50` | 物件偵測 | — | — | — | 圖 | toMarkdown 管線內部 | — | — | 僅 ingest 內部；非 Grill |
| `@cf/black-forest-labs/flux-1-schnell` | T2I hosted | — | — | — | — | HK 2104 ms（1 step） | per-tile／step | 2.1 s | **草稿圖 SKU**；不可取代 Seedream |
| FLUX.2 klein／dev、Leonardo | T2I **Partner** | — | — | — | — | klein HK multipart 400／5006（非 geo） | 見頁 | — | 官方成品 **Skip** |
| Deepgram aura／nova／flux | TTS／ASR **Partner** | — | — | — | — | 非文字 default | 見頁 | — | Skip |
| **無** `@cf/` T2V／I2V | — | — | — | — | — | Veo／Wan＝第三方 | — | — | **I2V 維持 Runware Seedance** |

**JSON Mode 官方名單（文件 2026-04-21，retrieved 2026-08-15）含：**  
`llama-3.1-8b-instruct-fast`、`llama-3.1-70b-instruct`（deprecated）、`llama-3.3-70b-instruct-fp8-fast`、`llama-3-8b-instruct`（deprecated）、`llama-3.1-8b-instruct`（deprecated）、`llama-3.2-11b-vision-instruct`、`hermes-2-pro`（deprecated）、`deepseek-coder-6.7b-awq`、`deepseek-r1-distill-qwen-32b`。  
**不含 glm-4.7-flash、granite、qwen3、gemma-4、kimi。** 社群 [cloudflare-docs#27786](https://github.com/cloudflare/cloudflare-docs/issues/27786) 指部分名單模型頁沒有 `response_format`——**以模型頁 schema 為準，不要賭文件名單。**

---

## 階段 × 模型建議

原則：簡單／低上下文 → **較小、無 reasoning（或思考關）**；難寫／IR → **glm + 思考開**；拓撲 → **TS**。Grill 全球預設 **留在 glm 思考關**（多語訪談），不是 HK 較快的 Granite。細節見 [`grill-final-approach.md`](./grill-final-approach.md)。

| 階段 | 主選 | 備選 | 為何 | 思考 | `max_tokens` 建議 | 輸入該多小 |
|------|------|------|------|------|-------------------|------------|
| **Grill**（多輪；每回合 1 題＋options＋brief patch，問到 confirm） | **`@cf/zai-org/glm-4.7-flash`** | fixture 過關才考慮 **新** granite-micro worker；(B) Llama-8b-fast 僅當要賭 JSON Mode | **多語對話**是這份工作；Granite 3B 英語優先、未證 zh-TW 不漏題。HK 526 vs 691 ms **不是**理由。同一 planner logical model。 | **OFF** | **256–384**（一題＋≤5 options＋recommendation） | 系統＜800 token；只傳 brief 缺口＋本回合＋附件狀態，**不要**整本 catalog／百科 schema |
| **Brief 編譯／官方 Crew pick／step 拓撲／assembler 設定** | **TypeScript**（`deterministic-draft`、`preferOfficialDefault`、document-ir／manifest） | 無 | Prime Agent 課：編譯器＋artifact 當變數，不是 IPython。LLM 選拓撲會發明 worker。 | — | 0 | 0 |
| **可選 draft**（骨架鎖定後填短 `prompt`） | `@cf/zai-org/glm-4.7-flash` | 同 logical 的 Runware `deepseek:v4@flash`（現況 planner fallback） | 要一點推理填 worker 短指令；仍小 JSON。**server 鎖 `worker_ref`**，LLM 只填字。 | **ON** | **512–768**（思考＋JSON 共用；勿 2048 當預設） | 只傳已鎖 steps 的 role＋reads／writes 殼＋用戶 brief 摘要；禁止再選模 |
| **Execute writer／researcher**（Markdown／DocumentIR／知識） | `@cf/zai-org/glm-4.7-flash`（現況 `writer.mid`／`researcher.junior`） | 同 worker 無 OR twin → 429 fail-closed；**禁止**改打 DeepSeek | 多語＋夠用結構；比 Gemma-4 快一個數量級（文字）。**較小模型不建議取代 writer**：IR／zh-TW 長文未證。 | **ON**（寫 IR／長 brief）；極短改寫可 OFF | **768–1024**（現況 clamp 1024；catalog 8192 會讓 reasoning 卡死） | 只傳該步 brief＋上一 artifact 摘要，不是整次對話 |
| **Execute QI checklist**（**獨立呼叫**） | 先維持 `@cf/zai-org/glm-4.7-flash`（`quality_inspector.junior`） | 若拍板「短 JSON 換小模」→ **新** `quality_inspector.junior.granite-4.0-h-micro`（須新 worker_id） | QI 必須與 writer 分開。Checklist 殼小，Granite  theoretically 更快；**zh-TW checklist 未 A/B**，故主選先不換，列為可拍板實驗。 | 維持 glm：**OFF 或 low**（分類不必長 CoT） | **256–512** | 只傳 checklist 欄位＋成品摘錄，禁止整篇重寫 |
| **QI FAIL escalate** | `@cf/openai/gpt-oss-20b`（新 mid inspector，mapping 已寫） | 不要自動 Kimi | 僅 FAIL 再打；Quote 含最壞一次 | ON | 512 | 只傳 FAIL 項 |
| **內容安全前置** | `@cf/meta/llama-guard-3-8b` | 不用 | HK 420 ms；intern 安全員維持 OR `:free` | 無 | 64–128 | 只傳待檢文字 |
| **Vision／掃描 OCR** | `@cf/google/gemma-4-26b-a4b-it`（draft OCR worker 已 seed、`!runtime_ready`） | Scout；用戶可選 Kimi OCR | 帶圖 probe 未做 → **不得 runtime_ready** | 看圖可 ON | 1024 | 單頁圖＋轉錄指令 |
| **Designer／I2V** | **Runware** Seedream／Riverflow／Seedance | FLUX schnell 僅 preview SKU | **不是 CF。** 無 hosted 影片、無 Seedream `@cf/` | — | — | — |
| **Assembler／born-digital extract／xlsx parse** | `local_tool` | — | 零 LLM | — | 0 | — |

### 為何 Grill 全球預設鎖 glm（Granite 降為實驗）

- Grill 是 **多輪、多語需求訪談**（每回合一題，問到 confirm），不是「分類／填一題」。IBM Granite H-Micro＝3B、指令微調英語為主，非英語可能較弱。
- 同一顆 glm **思考關＋小 prompt**＝營運最簡單（planner 已是 `PLANNER_PRIMARY_MODEL=@cf/zai-org/glm-4.7-flash`），且 CF 定位就是多語對話。
- HK 延遲差 **不得**當選模 KPI。Granite 只在 TS 腳本落地＋zh-TW／EN fixture ≥ glm 思考關之後，才值得為省錢 **新開** worker。
- **代價（若日後換 Granite）：** 必須 **新** `planner.assistant.granite-4.0-h-micro`。**不可**把 Granite binding 掛上現有 glm planner（ADR-0008）。

### 現況 code 對照（事實，非本檔要改）

| 位置 | 現況 | 與本決策的落差 |
|------|------|----------------|
| `planner/types.ts` | Grill+draft 都打 glm | **與全球預設一致**；若日後實驗 Granite → 新 worker／拆路由 |
| `workers-ai.ts` | **全域** `enable_thinking: false` | 應改 **per-stage**（Grill／QI 關；draft／writer 開） |
| `WORKERS_AI_MAX_OUTPUT_TOKENS=1024` | 全 CF 文字上限 | Grill 應再夾到 384 |
| `openrouter-planner.ts` | `maxOutputTokens: 2048` | 對 reasoning 過大；決策建議 Grill 384、draft 768 |
| 官方 pipeline | glm + `OFFICIAL_TEXT_MAX_OUTPUT_TOKENS=1024` | 與 writer 建議一致 |
| Production catalog | glm **未 republish** | 先 publish，再談換 Grill 模 |

---

## 明確「此階段不要用 LLM」

| 工作 | 為什麼零 LLM |
|------|----------------|
| Official Crew 匹配加速（allowlist ∩ capability ∩ geo） | `preferOfficialDefault` 已是排序；LLM 會漏模型名或發明第 13 個 official id |
| `worker_ref` 選定 | Server lock；用戶只選職級 |
| Step 順序、`reads[]`／`writes[]`、handoff 驗證 | Artifact 契約是 TypeScript |
| Assembler 版面／OOXML／PDF bytes | `document_assembler.utility.local` |
| Born-digital PDF／DOCX／XLSX 抽取 | local parser；xlsx = parse not OCR |
| Rate card、Quote、geo gate、circuit | 規則引擎 |
| 「要不要插圖」在 brief 已夠清楚時 | 模板／契約，不是再問一輪模型 |
| 把 FLUX 當 Seedream、把 DeepSeek 當 GLM fallback | 不同 logical model |

---

## 風險與未驗證項

| 項 | 狀態 | 含義 |
|----|------|------|
| CF 是否真吃 `enable_thinking`／`reasoning_effort` | **部分證實、本帳未 A/B** | CF `workers-ai-provider` 文件／[#501](https://github.com/cloudflare/ai/issues/501) 修過「參數打到 options 被丟掉」；必須放在 `env.AI.run(model, inputs)`。Z.ai 官方 API 用 `thinking: {type:disabled}`，**CF 路徑不是那套**。HK probe **沒有**測開關前後 latency。**拍板後第一個實作驗證：同 prompt、thinking on/off、看 `reasoning_content` 是否消失。** |
| JSON Mode 名單 vs glm／granite | **glm／granite 不在名單** | 繼續 prompt+parse。不要對 glm 開 `response_format`（現況註解：短預算會只剩 reasoning）。Llama-8b-fast 名單可能過時。 |
| HK geo | **文字 USABLE、GEO_BLOCK=0** | 不能外推 TW／SG／US 容量；429／3040 是 capacity 不是 geo |
| Granite zh-TW Grill JSON | **未測** | **不是**全球主選。實驗門檻：20 條 Grill fixture（zh-TW／en）parse＋問對題 ≥ glm 思考關才新開 worker |
| Gemma-4 帶圖 | **未探** | OCR／雪景 vision 不得 ready |
| 全域關思考 | 現況 adapter | 會讓 **writer IR 變弱**；不應當長期速度策略 |
| Production glm 未上架 | **已見 FAIL** | 換 Grill 模型前必須 republish，否則討論無意義 |
| Llama／Gemma 商用條款 | Legal 未簽 | Scout／Guard／Gemma-4 官方引用前複核 |
| 3B 最快 | 375 ms | 品質不足以當 Grill 主選 |

---

## 建議拍板清單

請逐列 ✓／✗／暫緩。

- [ ] **P0 先 republish** catalog `2026-08-14-workers-ai-glm-v1`（workers **與** official crew steps 同版）。未完成前不換 Grill 模型。
- [ ] **編譯器零 LLM**（brief 編譯／Crew pick／拓撲／assembler）維持，不重開。
- [ ] **Writer／researcher 官方預設**維持 `@cf/zai-org/glm-4.7-flash`，思考 **ON**，`max_tokens` ≤1024。不換成 3B／Granite／Kimi／glm-5.2。
- [ ] **QI 與 writer 分開呼叫**維持。QI 暫留 glm；**暫緩**新建 granite QI，直到 Grill A/B 有結論。
- [ ] **Grill 全球預設：** `@cf/zai-org/glm-4.7-flash`，思考 OFF，縮小 prompt，`max_tokens`≤384。多輪一題／回合，問到 confirm。**不是** Granite。SSOT：`grill-final-approach.md`。
- [ ] **Granite 暫緩：** 僅當 TS 訪談腳本落地且 zh-TW＋EN fixture ≥ glm 思考關，才新開 granite planner worker。HK 延遲不是理由。
- [ ] **思考開關 per-stage**（同意後才改 adapter）：Grill／QI 關；draft／writer 開。**反對**繼續全域 `enable_thinking: false`。
- [ ] **Designer／I2V** 維持 Runware；FLUX schnell 不得進官方成品步。
- [ ] **intern** 不綁付費 `@cf/`。
- [ ] **不**把 JSON Mode 當 glm 的依賴；不對 glm 開 `response_format`。
- [ ] Vision／OCR：Gemma-4 帶圖 probe PASS 前 `document_ocr.junior.gemma-4-26b-a4b-it` 維持 draft。
- [ ] 用戶貴 SKU（Kimi／glm-5.2／gpt-oss-120b／Gemini）可選；官方模板不引用。

---

## 不在本次做的事（不改 code）

- 不改 `workers-ai.ts`／planner router／catalog／`wrangler.jsonc` 生產旗標。
- 不 Admin publish、不 deploy、不重跑 production smoke（只記錄現況 FAIL）。
- 不擴大 `DURABLE_GENERATION_CREW_IDS`、不開 `ATTACHMENT_TO_MARKDOWN`。
- 不新綁 deprecated Llama 3／3.1／Gemma 3、不引入 AI Gateway 影片當 default。
- 不把所有角色塌成同一 `@cf/` 模型。

---

## 來源（retrieved_at 2026-08-15，另標者除外）

- 目錄：<https://developers.cloudflare.com/workers-ai/models/>（Last updated Aug 12, 2026）
- 定價：<https://developers.cloudflare.com/workers-ai/platform/pricing/>
- JSON Mode：<https://developers.cloudflare.com/workers-ai/features/json-mode/>
- Paid-plan：<https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/>
- Deprecations：<https://developers.cloudflare.com/changelog/post/2026-05-08-planned-model-deprecations/>
- GLM／Gemma-4／Kimi 模型頁與 changelog（2026-02–07）
- thinking 參數必須在 `inputs`：cloudflare/ai #501／workers-ai-provider@3.1.12
- 本 repo：`CONTEXT.md`；`docs/research/cloudagent/*`；`worker/src/providers/text/workers-ai.ts`；`planner/types.ts`；`plan/worker-catalog.json`；`wrangler.jsonc` `ai` binding
