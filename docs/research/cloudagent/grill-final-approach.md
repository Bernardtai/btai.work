# Grill 最終方案（可拍板）

> 狀態：**取代** [`stage-model-decision.md`](./stage-model-decision.md) 裡「Grill 主選 Granite」的建議。其他階段（writer／QI／TS 編譯器／Runware）**不重開**。  
> 日期：2026-08-15  
> 本檔不改 code、不改 wrangler、不改 catalog。  
> 證據：repo `session-brief.ts`／`grill-clarify.ts`／`openrouter-planner.ts`；CF Workers AI 目錄／changelog（retrieved 2026-08-15）；IBM Granite 4.0 H-Micro 模型卡；[`hk-model-probe.md`](./hk-model-probe.md)（延遲**僅供參考，不是選模理由**）。

---

## 0. 一句裁決

**全球預設 Grill = `@cf/zai-org/glm-4.7-flash`，思考 OFF，小 prompt，`max_tokens` 256–384。**  
Server 擁有整份訪談腳本（欄位順序、附件閘門、confirm）。模型只做語意 brief patch＋把「下一題」講成人話。  
**不要**把 `@cf/ibm-granite/granite-4.0-h-micro` 當全球預設。Granite 只在 fixture 證明 zh-TW＋EN（＋至少一種其他 locale）JSON／問對題品質 ≥ glm 思考關之後，才值得為省錢另開 worker。

選 glm **不是因為香港 691 ms**，而是因為這份工作是**多語、多輪需求訪談**，不是單次分類器。

---

## 1. Grill 是什麼（先澄清誤讀）

**一題／回合 ≠ 全程只問一題。**

| 錯 | 對 |
|----|----|
| 整段對話只准問一次 | **每一回合只問一個決策維度**，下一回合再問下一個 |
| 用戶說「給我一份研究」就該去 draft | 必須問到 brief 齊＋雙方確認 |
| 模型自己決定問什麼、問幾題 | **Server 決定下一個缺口**；模型不得跳題、不得一次塞三題 |
| 欄位填滿就自動開做 | `confirmed=false` 直到用戶明確確認；UI 出 **建立 Crew** CTA |

停止條件（兩邊都同意）：

1. `isBriefComplete`：`deliverable`＋`content_topic`＋（非純圖／I2V 時）`style_media`＋（文件類）`scale` 都有值。  
2. Server 設 `brief_field=confirm`，問句是摘要＋確認，不是再發明新維度。  
3. 用戶明確確認（點 CTA／「確認／準備好／go ahead」）。**禁止**模型自把 `brief.confirmed=true`。

現況 code 已對齊「每回合一題」：`missingBriefFields` 回傳有序缺口，`buildMissingFieldGrill` 只取 `missing[0]`；planner prompt 也寫「If any of the 4 fields is missing: ask ONE question」。缺的是：**訪談腳本還不夠覆蓋「研究種類／附件先問」**，以及決策稿把 Grill 誤寫成「分類／填一題 → 用 3B Granite」。

---

## 2. 誰擁有什麼

### Server（TypeScript，零 LLM）— 訪談腳本

這些**可以、也應該 100% TS**，不要交給模型發明：

| 腳本 | 規則 |
|------|------|
| **欄位順序** | 固定：`deliverable` → `content_topic` → `style_media` → `scale` → `confirm`。研究意圖時，在 `content_topic` 前或內插入「哪一種研究」（市場／學術／競品／內部報告…）。 |
| **附件閘門** | MIME／ready／degraded 由 server 判。I2I／「放大這張圖」／I2V：**沒有 ready image → 下一題必須是要來源圖**，不准先問風格／張數。有 ready image → `applyTypedSourceImageTransform` 設 `goals.transform+image`。 |
| **Confirm 旗標** | 只有 CTA／明確確認文案；`isBriefReadyToConfirm === isBriefComplete`。 |
| **選項契約** | `allowlistedChoiceIds`＋`applyChoiceToBrief`＋`validateGrillChoice`。模型亂發明的 id 丟掉，退回 `buildMissingFieldGrill`。 |
| **編譯／挑官方 Crew／拓撲／assembler** | 維持 TypeScript，零 LLM。 |

現況已有大半：`missingBriefFields`、`buildMissingFieldGrill`（zh-TW／zh-CN／en 文案）、附件 untrusted 區塊、I2I transform hint。**還沒 100% 的是：**「enhance 無圖 → 先要圖」與「research → 先問種類／格式／要不要圖」尚未寫成獨立腳本步（今日會被壓成四欄位裡的下一格，品質靠模型自由發揮）。

### 模型 — 只做變小後的工作

1. 把本回合**自由輸入**解成 brief patch（多語語意，不靠關鍵字表）。  
2. 用用戶語言寫**這一題**的 `question`／`recommendation`／option labels（可覆寫 TS 模板的語氣，**不可改 `brief_field` 或選項 id 維度**）。  
3. 回傳小 JSON：一題＋2–5 options＋`recommended_choice`＋brief patch。

模型**不准**：選 `worker_ref`、發明第 13 個 official crew、一次問三題、沒圖卻當已有原圖、自動 confirm。

因此：把腳本收回 TS 之後，模型不再是「會不會想到該問研究種類」的面試官，而是**語意填表＋措辭**。這讓「要不要換 3B」變成品質實驗，不是架構必需。

---

## 3. 候選模型（全球品質，不是 HK RTT）

CF 目錄（2026-08-15）**只有** `@cf/ibm-granite/granite-4.0-h-micro`。IBM 自家還有 granite-4.0-h-tiny／h-small，**Workers AI 未上架**，排除。

| 模型 | 多語／訪談適配 | JSON | Thinking | 為何列／排除 |
|------|----------------|------|----------|--------------|
| **`@cf/zai-org/glm-4.7-flash`** | CF changelog：**為多語對話與指令跟隨優化**；131k ctx；官方 writer／planner 已用 | 不在 JSON Mode 名單；靠 prompt+parse（現況） | 有；Grill **必須關** | **全球預設** |
| `@cf/ibm-granite/granite-4.0-h-micro` | IBM：3B hybrid；語言表含 Chinese，但**指令微調以英文為主**，「非英語表現可能不如英語」，建議 few-shot | IBM 宣稱原生 JSON；**不在** CF JSON Mode 名單 | 無 Reasoning 標籤 | 便宜、適合分類；**未證**多輪 zh-TW 訪談不會漏題。**不當預設** |
| `@cf/qwen/qwen3-30b-a3b-fp8` | Qwen 系列中文強、標 multilingual | 不在 JSON Mode 名單 | **有**；開思考會吃共用 `max_tokens` | 可當實驗備選，但要新 worker＋關思考；不比「已在用的 glm 關思考」更簡單 |
| `@cf/meta/llama-3.1-8b-instruct-fp8`／`-fast` | 英文中心；zh-TW 未證 | `-fast` 在舊 JSON Mode 名單（社群質疑過時） | 無 | 備選僅當要賭官方 JSON Mode。基礎 `llama-3.1-8b-instruct` **Deprecated 2026-05-30，勿新綁** |
| `@cf/meta/llama-3.2-3b-instruct` | 太小 | 無 | 無 | **勿 Grill** |
| `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | 重、ctx 24k | 在名單 | 無 | 貴；官方不要 |
| `@cf/mistral/mistral-small-3.1-24b-instruct` | 偏歐語＋vision | tools | 無 | 過重；非本階段 |
| `@cf/mistral/mistral-7b-instruct-v0.2` | — | — | — | **Deprecated** |
| `@cf/deepseek-ai/deepseek-r1-distill-qwen-32b` | 純 reasoning | 在 JSON Mode 名單 | **有** | 貴；**勿 Grill** |
| `@hf/nousresearch/hermes-2-pro-mistral-7b` | — | 舊名單 | — | **Deprecated** |
| `@cf/aisingapore/gemma-sea-lion-v4-27b-it` | SEA | — | — | 非全球預設 |
| `@cf/google/gemma-3-*` | — | — | — | Deprecated／DENIED；勿綁 |

HK probe 延遲（Granite 526 ms／glm 691 ms／3B 375 ms）**不得**當主選理由。全球用戶的瓶頸是「問錯題／漏問／JSON 爛／語言崩」，不是 165 ms。

### Granite micro 夠不夠？

**不夠當全球預設面試官。** 夠當「TS 已指定 `brief_field`＋allowlist 之後的快措辭／分類器」——而且連這層都**尚未**用 zh-TW＋EN fixture 證明。

若把「give me a research」整段訪談丟給 3B、又讓它自己排題，高風險漏「哪一種研究／要不要圖／格式」。IBM 自己寫非英語可能較弱；我們的產品必須同時服務 EN、zh-TW 與其他 locale。

### 為何全球預設是 glm 思考關，不是 Granite

1. **工作定義改了：** 多輪、多語、語意填 brief，不是 HK 低延遲單次分類。  
2. **CF 對 glm 的產品定位就是多語對話**；Granite 3B 是 edge／agentic IF，英語優先。  
3. **營運：** planner 已是 `PLANNER_PRIMARY_MODEL=@cf/zai-org/glm-4.7-flash`。同一 logical model，不必為 Grill 另開 worker（ADR-0008：不可把 Granite binding 掛上 glm planner）。  
4. **速度策略已拍板：** 不靠全域關思考；**這一階段**關思考＋夾 token＋縮小 prompt 就夠。現況 adapter 全域 `enable_thinking: false` 是過渡，**writer 仍要 ON**。  
5. **成本：** Grill 每回合輸出 ≤384 token，glm $0.06／$0.40 per M 可接受。省下的 Granite 差價不值得用漏題換。

### Granite 何時仍合理

同時滿足才換（新 `planner.assistant.granite-4.0-h-micro`，**禁止**靜默換模）：

- TS 訪談腳本已含：研究種類、格式、插圖、附件先問、confirm。  
- ≥20 條 fixture（至少 zh-TW、EN；建議再加 zh-CN 或 JA）：JSON parse、`brief_field` 命中、不漏附件閘門，**≥ glm 思考關**。  
- 目的是成本／容量，不是「香港比較快」。

未過 fixture → **維持 glm**。Qwen3 同理：只有 glm 思考關在某語系明顯崩、且 fixture 勝出才考慮。

---

## 4. 走位範例（腳本＝TS，措辭＝模型）

### 4.1「give me a research」／「給我一份研究」

用戶只給目標大類。`goals.research=true`。Server 缺口順序（建議寫進腳本，今日尚未全落地）：

| 回合 | `brief_field` | Server 為什麼問 | 例題（模型可改語氣，不可改維度） |
|------|---------------|-----------------|----------------------------------|
| 1 | `content_topic`（或未來 `research_kind`） | 哪一種研究 | 市場／學術文獻／競品／內部決策簡報？ |
| 2 | `deliverable` | 格式 | PDF／Markdown／DOCX？（推薦 PDF） |
| 3 | `style_media` | 要不要圖 | 純文字 vs 含插圖 |
| 4 | `scale` | 篇幅 | 短／中／長（有圖則帶張數） |
| 5 | `confirm` | 雙方同意 | 摘要四欄＋「建立 Crew」 |

每回合只出現上表那一題。用戶若第一句已說「英文競品 PDF、不要圖、約 2000 字」，TS 一次填多欄，**跳過已填**，直接 confirm。夠清楚可 0 題（CONTEXT 原意保留）。

### 4.2「enhance this image」／「把這張圖放大」——**沒有附件**

| 回合 | Server 閘門 | 例題 |
|------|-------------|------|
| 1 | 無 ready image → **附件閘門**（先於風格） | 請先上傳要處理的原圖 |
| 2 | 有圖後：`goals.image+transform`，`deliverable=image` | 目標解析度／輸出張數 |
| 3 | 風格未填 | 清晰寫實／電影感／插畫？（I2I 可用預設跳過） |
| 4 | `confirm` | 摘要＋ CTA |

有附件且 MIME 為圖：回合 1 直接跳過。附件 degraded／needs_ocr：誠實問限制，**不准假裝已讀懂**。

---

## 5. 階段 × 模型（更新後）

| 階段 | 主選 | 備選 | 思考 | `max_tokens` | 輸入 |
|------|------|------|------|--------------|------|
| **Grill**（多輪；每回合 1 題＋options＋brief patch） | **`@cf/zai-org/glm-4.7-flash`** | 日後 fixture 過關才考慮 **新** granite-micro worker；Qwen3 僅當 glm 某語系崩 | **OFF** | **256–384** | 系統＜800 token：CURRENT_BRIEF 缺口＋本回合 user＋附件狀態（有／無／degraded）。**不要**整本 catalog。WORKER_ROLES 最多壓成「有 PDF／有圖／有影片」三旗 |
| Brief 編譯／官方 Crew pick／拓撲／assembler | **TypeScript** | 無 | — | 0 | 0 |
| 可選 draft | glm-4.7-flash | 同 logical Runware DeepSeek flash | **ON** | 512–768 | 已鎖 steps 殼＋brief 摘要 |
| Writer／researcher | glm-4.7-flash | 同 worker 無 twin → fail-closed | **ON** | ≤1024 | 該步 brief＋上一 artifact 摘要 |
| QI（獨立呼叫） | glm-4.7-flash | granite QI **暫緩** | OFF／low | 256–512 | checklist＋摘錄 |
| QI FAIL escalate | gpt-oss-20b | 不要自動 Kimi | ON | 512 | FAIL 項 |
| Designer／I2V | **Runware** | FLUX schnell 僅 preview | — | — | — |

與決策稿差異：**Grill 主選從 Granite 改回 glm 思考關。** 其餘列不變。

---

## 6. 風險

| 項 | 狀態 | 含義 |
|----|------|------|
| glm 思考關後的多語 Grill 品質 | **未 A/B** | 第一個實作驗證：同 prompt、thinking on/off，確認 `reasoning_content` 消失且 JSON 仍 parse |
| 現況 Grill prompt 太大 | **已知** | `openrouter-planner.ts` 塞完整 WORKER_ROLES＋百科 schema；應縮成缺口＋三能力旗。不縮就關思考也慢 |
| 訪談腳本未 100% TS | **已知缺口** | 無圖 enhance、research 種類／格式可能仍靠模型自由發揮 → 實作時補腳本，不靠換模 |
| Granite 非英語 | IBM 模型卡明示較弱 | 未過 fixture 不得上全球 |
| JSON Mode | glm／granite 都不在官方名單 | 繼續 `extractJsonObject`；壞 JSON → TS fallback `buildMissingFieldGrill` |
| Production glm 未 republish | Stage A/B FAIL | 換 Grill 模之前先 publish；本裁決**不**要求換模 |
| ADR-0008 | 硬約束 | Grill 若日後換 Granite＝新 worker，不是改 binding |
| HK／TW／SG 延遲差 | 未當選模依據 | 429／3040 是容量 |

---

## 7. 拍板清單

請逐列 ✓／✗／暫緩。先前清單除 Grill 列外維持原意。

- [ ] **Grill 定義：** 每回合一題，問到 brief 齊＋明確 confirm CTA；不是全程一題。
- [ ] **訪談腳本 Server 擁有：** 欄位順序、研究種類、附件先問、confirm、選項 allowlist。模型只 patch＋措辭。
- [ ] **全球預設 Grill 模型：** `@cf/zai-org/glm-4.7-flash`，思考 **OFF**，`max_tokens` ≤384，縮小 prompt。理由＝多語訪談品質＋同一 planner worker，**不是** HK 延遲。
- [ ] **不**把 Granite micro 當全球預設。CF 無 granite tiny／small。
- [ ] **Granite 僅實驗：** TS 腳本落地後，zh-TW＋EN fixture ≥ glm 思考關，才新開 granite planner worker。
- [ ] **不**用 Llama 3B、deprecated Llama 3.1、DeepSeek-R1 distill、Hermes、Gemma 3、Sea-Lion 當官方 Grill。
- [ ] Writer／researcher 維持 glm **思考 ON** ≤1024。QI 暫留 glm。編譯器零 LLM。Designer／I2V 維持 Runware。
- [ ] 思考開關 **per-stage**（同意後才改 adapter）：Grill／QI 關；draft／writer 開。反對長期全域關思考。
- [ ] P0 catalog republish 仍要做；與本 Grill 換模無關。
- [ ] intern 不綁付費 `@cf/`。不對 glm 開 `response_format`。

---

## 8. 不在本次做的事

- 不改 application code、不 deploy、不 publish。  
- 不重開 writer／QI／Runware／全域關思考策略。  
- 不把 HK probe 延遲寫進選模 KPI。
