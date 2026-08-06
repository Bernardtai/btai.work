# Geo-aware Assistant／Worker 路由完整實作計畫

> **📚 拆分閱讀版（建議從此進入）**：[`geo-aware-assistant/README.md`](./geo-aware-assistant/README.md)  
> 內含獨立驗證裁決、現況 vs 目標方案、分期精簡版、以及 `07-study-guides/` 逐題學習文件。  
> **✅ Unknown／fail 策略裁決（2026-08-04）**：[`geo-aware-assistant/08-decision-fail-policy-and-flows.md`](./geo-aware-assistant/08-decision-fail-policy-and-flows.md) — 主政策 **`asia_default_capability_closed`**（缺訊號 → `asia_primary`；Quote 後 capability／logical-model 封閉）。本檔 §3.3／`isGlobalOnlyEligible` 保留為終態／合規選項，**不再**作為 P0 unknown 唯一策略。  
> **本檔定位**：2026-08-04 完整終態原稿／archive（不刪除）。日常決策與 onboarding 請用拆分目錄；細節／測試矩陣／adversarial notes 仍以本檔為準。

---

> 狀態：**Plan first／action later；待人類審核，未獲核准前不得實作**  
> 建立日期：2026-08-04  
> 對抗評估：依 Addy Osmani agent-skills 的 `doubt-driven-development` 方法，由 **GPT-5.6 Terra Medium** 完成 fresh-context cross-model adversarial evaluation；發現已逐項 reconcile 至架構、tasks 與測試  
> 模型能力審核基準：**2026-08-04**；model／endpoint／pricing／privacy皆屬時點證據，需依expiry重新probe  
> 追加設計評估：兩份 **Cursor Grok 4.5** 分析（Assistant Admin Capability Route Registry；Crew Composition／Worker Picker／Prompt／Step／Solidity）已reconcile進同一架構  
> 最終複核：**GPT-5.6 Terra Medium** final review 的5項finding均分類為actionable並回寫全文  
> Universal Crew／current capability／Auto Router稽核基準：**2026-08-04**；READY與all-location皆依可執行證據導出  
> 指定路徑拼寫：保留 `plan/enhncement/`  
> 範圍：Assistant、Planner、Catalog／Provider routing、Crew materialization、Quote／Task、Admin 與治理  
> 明確不包含：本文件不改產品程式、不執行 migration、不發布 Catalog、不呼叫付費模型、不提交 Git

## 0. 執行摘要

本計畫把「使用者能否使用服務」、「Cloudflare Worker 在哪裡執行」、「模型 provider 在哪裡處理」、「資料在哪裡持久保存」拆成四個正交維度。系統先由 **deterministic policy resolver** 根據當次短效 `request.cf.country` signal、Catalog policy version、provider endpoint、模態、隱私、健康度與 Quote 預算，產生 eligible Worker／binding allowlist；DeepSeek 只能在該 allowlist 內解讀需求與規劃，**LLM 永不裁決政策**。

推薦架構：

1. `policy_registry` 採 Catalog 頂層 registry；**binding 是 policy SSOT**，logical model route 定義共同上限，Worker 只能引用額外限制並可證明地加嚴、不能放寬。Admin 顯示 effective projection，不建立第二份可寫真相。
2. eligibility 必須同時通過兩個互不替代的 deterministic gate：`user_country product policy` 與 `provider account/egress execution policy`。`request.cf.country` 只是一個短效 request signal，**不是 provider ToS、account 或 egress 合法性的成功證據**。unknown只由唯一`isGlobalOnlyEligible(...)`逐binding推導，Worker/coverage badge不可手填放寬。
3. 不永久保存原始 country 或 location profile；每次敏感流程建立短 TTL、具 provenance 的 signed `policy_decision_id`。TTL約束首次provider submit；已記錄job只按immutable task/stage snapshot continuation，不得重送submit或重複計費。
4. 免費 Assistant 採兩層 analyzer→Planner；獨立 `assistant_capability_routes`（ACR）按capability管理platform-funded primary/replacements/budget/policy，不污染Worker/Quote的`model_routes` SSOT。
5. Official、My Crew、Assistant draft與approved replan的外部seam統一為`resolveExecutablePlan()`，內部唯一深模組為`CrewCompositionEngine.compose()`；Quote與Task只消費immutable materialized snapshot。
6. preflight 可跨 logical model／職級替換並重新完整計價；Quote 後 runtime 只能依 frozen ordering 做「同 logical model、不同 binding」fallback。任何跨 logical model／Worker recovery 必須 `needs_requote`，維持無 silent paid recovery。
7. publish保存immutable Catalog+ACR revision bundle；rollback以CAS transaction驗refs後建立新的published version。ACR coupling未裁決前，此能力只能稱推薦baseline，不得宣稱full rollback。
8. capability READY必須有真實adapter/executor、closed ArtifactContract、rate、tests與交付/lifecycle證據；目前`all_location_guaranteed` Worker/Crew集合為空，Assistant可靠fallback只有純文字。Auto Beta只作受約束的Assistant text fallback，不能補Paid Crew或多模態runtime缺口。

---

## 1. 目標、非目標、現況與缺口

### 1.1 目標

- 在 first message、Crew 選擇、Quote、Task 建立與每步 provider submit 前，以同一 resolver 判斷 eligibility。
- TW、HK、unknown 等位置得到可預期、可測、可 audit 的 effective policy。
- Assistant 支援 text／image／video／audio／PDF／DOCX／scanned PDF／mixed attachments與安全URL observations，且不同輸入可用不同 analyzer，不要求一個模型包辦。
- 從 desired artifacts 反推最少充分 Crew topology，明確定義每步 `reads[]`、`writes[]`、MIME、品質 gate、成本與 latency。
- Admin 能編輯 policy SSOT，並查看每個 Worker 的 effective eligible regions、coverage gap、replacement group 與 publish blockers。
- Admin能在獨立「Assistant路由」區管理ACR draft→publish、probe evidence、coverage/cost/quality與kill switch，不把Assistant default寫入`model_routes`。
- Crew composition可重現地完成topology→eligibility→picker→prompt→step manifest→solidity→materialization，並保留server-only selection evidence。
- 以Current Capability Truth Table區分READY/PARTIAL/GAP/OUT_OF_SCOPE，禁止用schema/roster/`executable:true`誤宣稱能力或all-location coverage。
- 保持既有產品不變式：Assistant 平台成本、consumer 不見 model／provider ID、Quote→Reserve→Capture→Release、無 silent paid recovery、Official Crew Launch Standard。

### 1.2 非目標

- 不用 US relay、VPN、代理或 Placement 來規避 provider 的使用者／服務國家限制。
- 不要求 browser geolocation permission，不取得 GPS、城市、精確地址或長期保存 IP。
- 不讓 LLM、前端、`Accept-Language`、locale、timezone 或模型自行猜測政策。
- 不把 Smart Placement 誤當 data residency，也不宣稱 Queue／Cron 因 API hostname regionalized 就自動符合地區執行。
- 不在 consumer UI 暴露 canonical Worker ID、model ID、provider、policy raw JSON 或限制國家清單。
- 不把 runtime fallback 當成 preflight eligibility 的替代品。
- 不在本計畫新增第 13 個 official Crew；現況仍是 12 個 executable official Crews。

### 1.3 Repo 現況（含行號錨點）

- `CONTEXT.md:23-32` 已鎖定 Credits、Quote→Reserve→Capture→Release、consumer model ID 隱藏、Assistant 平台成本，以及 Planner 只能從 `runtime_ready ∧ ¬circuit-open` allowlist 規劃。
- `CONTEXT.md:35-39` 已鎖定獨立 Admin、Catalog draft→publish 與目前 Catalog／Admin 優先開發順序。
- `plan/architecture.md:47-61` 把 Worker→Model Registry→Runware／OpenRouter 定義為現有 AI seam，並要求 fallback 不比 rate basis 更貴。
- `plan/architecture.md:109-119` 已將 Catalog／Model Registry、ProviderRegistry、SkillRunner 分為深模組；geo resolver 應落在 Catalog routing seam，而非散落 UI／adapter。
- `plan/worker-catalog.schema.md:28-83` 現有 route 有 logical model、abilities、bindings、rate cards 與 fallback，但沒有 country／processing region／residency／policy provenance。
- `plan/worker-catalog.schema.md:248-250` 已定義 Quote ceiling 與 Capture 規則；所有 replacement 必須尊重。
- `plan/admin-panel.md:75-115` 已定義 draft→publish 為唯一 Catalog 寫入 seam；effective policy 必須是 projection，不另造第二份可寫 SSOT。
- `plan/admin-panel.md:149-188` 現有 Worker UI 可編 logical model、bindings、rate、abilities，但未呈現 effective geo／replacement coverage。
- `plan/openapi.yaml:501-725` 現有 Chats API 是 platform-billed，planner 以 published allowlist 產生 My Crew；附件與 geo policy 尚未完整契約化。
- `plan/openapi.yaml:977-1046` Quote 與 Task 契約維持 Quote 後 Reserve；execution snapshot 是 server-only。
- `plan/openapi.yaml:1656-1694` Quote DTO 已是 Role-forward 且有 `max_reserved_credits`，可擴充 server-only policy snapshot 而不洩漏模型資訊。
- `worker/src/chats/service.ts:251-258` draft 前會取得 Planner Worker allowlist，但目前只傳 `execution_region`，沒有 user eligibility context。
- `worker/src/chats/service.ts:1174-1194` 已把 chat attachments 以 first-class `asset_ids` 驗 owner／ready 並合併到 session。
- `worker/src/chats/service.ts:1232-1250` Planner turn 同時取得 public Crew 與 Worker context，適合作為 deterministic allowlist 的接線點。
- `worker/src/chats/service.ts:1370-1393` My Crew 產生後會 best-effort 建 Quote；新設計應把 materialization 置於 Quote 前，不能讓 template 直接進 Quote。
- `worker/src/chats/types.ts:52-80` Chat request 目前只有 message／choice／asset IDs，沒有 normalized attachment analysis 或 location context。
- `worker/src/planner/intent-brief.ts:28-58` 已有 typed `IntentBrief` 與 `input_artifacts`，可 additive 升版，不需另造平行 brief。
- `worker/src/planner/draft-pipeline.ts:98-184` 已有 strict parse→WorkerInstruction enrich→`verifyCrewPlan` fail-closed pipeline。
- `worker/src/planner/plan-verifier.ts:117-252` 已驗 allowlist、availability、circuit、MIME、handoff、prompt 與 step cap，但未驗 policy version、replacement contract、成本／latency budget。
- `worker/src/planner/openrouter-planner.ts:150-181` draft prompt 已要求 worker_ref 只能來自 allowlist、保留 skeleton IO；可繼續使用，但 policy allowlist 必須在送入前確定。
- `worker/src/planner/openrouter-planner.ts:281-299` 現行 Planner 固定 OpenRouter primary→Runware fallback；fallback 尚未帶 modality／privacy／geo／cost contract。
- `worker/src/planner/worker-context.ts:61-78` 註解明確寫 Browser country 不使用，預設 health key 為 `worker-egress`；這正是本計畫要補的 service eligibility 缺口。
- `worker/src/catalog/document-types.ts:21-33` provider binding 目前只有 provider、provider model、priority、成本、config override。
- `worker/src/catalog/document-types.ts:54-94` Worker 已有 `runtime_ready`、IO contract、single logical model 與 bindings，但沒有 replacement group／effective policy projection。
- `worker/src/catalog/validate.ts:6-11` publish invariants 已集中於 Catalog validator，geo／replacement gate 應加在此。
- `worker/src/catalog/validate.ts:149-168` route binding 現只驗 provider 與 model ID，未驗 policy ref、coverage、同 modality／privacy／cost contract。
- `worker/src/providers/health.ts:1-17` provider health 目前以 execution region／account／model keyed，並明確不是 user country；這應保留，不能把 health 與 service eligibility 混為同一欄。
- `worker/src/assets/service.ts:1-30` upload intent 已接受 image、PDF、DOCX、MP4 等 MIME。
- `worker/src/assets/ownership.ts:8-14` chat／task owner gate 實際只允許 image、Markdown、plain text，PDF／DOCX／video 尚被拒絕，是多模態 Assistant 的直接缺口。
- `worker/src/assets/ownership.ts:149-158` assets 目前只被投影成簡單 `IntentBrief.input_artifacts`，尚無 analyzer result、page／duration／extraction provenance。
- `worker/src/pricing/my-crew-quote.ts:45-121` My Crew Quote 會 resolve runtime-ready Worker、bindings 與 artifact contracts，但尚未 materialize geo-eligible replacement。
- `worker/src/pricing/my-crew-quote.ts:177-249` Quote snapshot 已凍結 catalog version、steps、bindings 與 ceiling，適合再凍結 policy decision、候選順序與 materialization versions。
- `worker/src/quotes/service.ts:124-184` Quote 只讀 published Catalog並 hash execution snapshot；geo-aware materialization 必須在此之前完成並納入 hash。
- `worker/src/tasks/service.ts:1132-1193` 現有 official execution 仍依 `crewId` 分支到專用 pipeline；若 execution 不改為消費 materialized snapshot，Quote 前替換不會生效。
- `worker/src/execute/dispatch.ts:193-197,265-281` 現有 region 403 會跨 DeepSeek／Kimi logical model 重試，與 ADR-0008「同 logical model binding fallback」及 Quote ceiling 不變式衝突，必須先移除／收斂。
- `worker/src/queue/message.ts:1-36` 與 `worker/src/queue/consumer.ts:124` 現有 Queue message 未攜帶 signed policy decision，consumer 直接 `executeTask()`；延遲或重送可能越過 policy expiry／revision。
- `worker/src/tasks/replan-remaining.ts:1-4` 已明定 replan 必須 user-approved 並建立新 Quote，應維持。
- `apps/admin/src/pages/WorkerDetailPage.tsx:13-50` 現行 binding form 沒有 geo／privacy／processing region／replacement 欄位。
- `apps/admin/src/pages/WorkerDetailPage.tsx:340-413` Worker、rate card、model route 分開 PATCH；新欄位仍應寫 draft，effective projection只讀。
- `apps/admin/src/lib/api.ts:65-87` Admin binding／route TypeScript types 目前缺少 policy refs 與 replacement contracts。
- `worker/migrations/0001_initial.sql:8-27` users／sessions 沒有 account-declared service country。
- `worker/migrations/0006_chat_sessions.sql:10-40` chat session／message schema 沒有短期 location signal 或 IntentBrief analysis version。
- `wrangler.jsonc:1-20` 現況沒有 Placement／Regional Services 語意；不能由部署設定推論 provider eligibility。

### 1.4 主要缺口

1. 現有 health 與 `runtime_ready` 能回答「這個執行路徑現在能否跑」，但缺少彼此獨立且都強制的 user-country product gate 與 provider-account/egress execution gate。
2. Geo policy 無 country／macro-region allow／deny、unknown/default、來源、版本、有效日期與 processing region。
3. policy 若複製到每個 Worker 會 drift；舊計畫的 Worker override 也會削弱 SSOT。
4. Assistant 沒有附件分析層；PDF／DOCX／video 在 owner gate 會被拒絕。
5. Official 主要走 crewId 硬編碼 pipeline，My Crew 另有 Quote resolver；尚未收斂到同一 `resolveExecutablePlan`，也未保證 Task 只消費 Quote snapshot。
6. replacement 目前偏向 runtime image recovery，沒有通用 replacement family、prompt adapter 或 Quote 前 substitution contract。
7. OpenRouter request 尚未把 `order`、`allow_fallbacks`、`require_parameters`、`data_collection`、`zdr` 與平台 policy 一起凍結。
8. 現有 region 403 跨 logical-model fallback 違反 ADR-0008；Queue 也沒有短效 signed decision 的 expiry／revision submit gate。
9. Assistant目前沒有per-capability platform-funded registry；若把default塞入`model_routes`，會混淆Worker Quote/rate SSOT與Assistant成本治理。
10. Crew topology、Worker選擇、prompt、step manifest與solidity尚未收斂成單一deep module，容易讓Official/My/Assistant/replan產生平行行為。
11. Catalog/schema/roster中的modality或`executable:true`會讓「已宣告」看似「可交付」；目前缺少統一implementation-evidence readiness gate與capability truth projection。

### 1.5 Current Capability Truth Table（稽核日：2026-08-04）

狀態enum固定為`ready | partial | gap | out_of_scope`。`ready`不是schema宣告，而須**同時**具備：

1. Worker／route已`published + active + runtime_ready`；
2. 真實adapter／executor能送出provider submit或執行local tool，不是stub；
3. closed `ArtifactContract`完整描述reads/writes/MIME/schema；
4. 已驗證rate card與Quote ceiling；
5. contract/integration tests PASS；
6. generation另需consumer可用preview/download，以及quality/lifecycle evidence。

任一條缺失都不得投影`ready`。roster、model modality、schema、prompt、stub、未驗證provider ID或單獨`executable:true`都只算`aspirational` evidence；draft不得被public/Admin projection誤標READY。

| Capability | 現況 | 2026-08-04 evidence truth | 缺口／邊界 |
|---|---|---|---|
| Text analysis／intent／generation | `ready` | DeepSeek Planner、researcher/writer、`executeText`已有可執行鏈 | 仍受binding geo/privacy/rate與Quote snapshot約束 |
| Image understanding | `partial` | 雪景專用vision path存在 | 通用OpenRouter client仍是text-only parts，不能宣稱generic image analyzer READY |
| Image generation | `ready` | runtime generation、artifact與交付鏈存在 | 每binding仍需policy/rate/quality evidence |
| Image edit／outpaint | `ready` | edit/outpaint executor與artifact交付鏈存在 | replacement與region matrix仍逐binding驗證 |
| Video understanding | `gap` | transcriber只有宣告/stub | 無runtime-ready analyzer adapter/executor |
| Video generation | `partial` | image-to-video（I2V）可執行 | 泛用T2V、avatar、motion多數尚未runtime-ready；不得由I2V外推 |
| Video processing | `partial` | `mux_audio`可執行 | fixed/local mux不是完整transcode、timeline edit或剪輯能力 |
| Audio understanding／ASR | `gap` | 無完整runtime chain | 缺adapter/executor、contract、rate與tests |
| Arbitrary audio generation | `gap` | 無TTS/music/SFX runtime | fixed BGM mux是`fixed_asset_mux`，不等於audio generation |
| Fixed BGM mux | `ready` | 既定資產的mux executor可執行 | tag固定為`fixed_asset_mux`；不得外推TTS/music/SFX或voice enhancement |
| Voice enhancement | `gap` | 現有實作僅mux-oriented | 「Video Voice Enhancer」名稱暗示voice enhancement，與mux-only實作有誤導風險；列§18必要spec/product naming review |
| Document | `partial` | born-digital PDF/DOCX extract與assemble可執行 | scanned PDF OCR／layout recovery仍缺完整runtime chain |
| URL→text | `gap` | 只有§5.6安全adapter設計 | safe fetch/Firecrawl adapter尚未實作，不得投影READY |
| 3D | `gap` | Tripo／Hunyuan／GLB僅宣告或延後 | 無runtime-ready executor、closed GLB contract、rate card、preview/download與lifecycle evidence |

明確結論：

- 目前`all_location_guaranteed` Worker集合與完整Crew集合都是**空集合**。它要求對產品服務國家全集逐binding有未過期雙gate、execution、privacy、cost、health與完整chain evidence；不能由coverage badge推測。
- 基本Assistant目前只有純文字路徑可可靠降級。任何附件都必須經完整`MIME → extract/preprocess → analyzer → provenance fan-in → IntentBrief`鏈；缺一環時採`text_only_degraded + Grill`，不得默默忽略附件或假裝理解。
- 只篩`global_only_eligible`不會自動補齊image/video/audio/document/URL/3D生成或分析能力，也不保證all locations。
- 四個詞彙分欄：`evidence_derived_universal`是coverage投影；`global_unspecified`是無明確residency；`global_only_eligible`是unknown request的derived gate；`all_location_guaranteed`是產品服務國家全集證明。它們互不替代。
- 模型的跨輸入理解能力命名為`omni_modal_capability`，不可再用`universal`表示multimodal，以免與coverage／all-location混淆。

---

## 2. 先糾正架構概念：四個位置不是同一件事

| 維度 | 問題 | 建議真相來源 | 不可推論 |
|---|---|---|---|
| User service eligibility | 當次使用者能否使用某 provider／model service？ | 短效 `request.cf.country` provenance + versioned product policy；不永久保存country | Worker colo 在 US 不代表使用者變成 US eligible |
| Worker execution colo | Cloudflare 在哪個 colo 執行 fetch handler？ | runtime `request.cf.colo`、`cf-placement`、部署配置／Regional Services | 不代表外部 provider 在該地處理 |
| Provider processing region | prompt／附件在哪個 provider endpoint／region 解密與推論？ | binding endpoint metadata、OpenRouter EU domain／provider contract | OpenRouter 一般 endpoint、ZDR 不等於特定處理地區 |
| Data residency | D1／R2／KV／logs／provider retention 最終存在哪裡、多久？ | 各 storage jurisdiction、Regional Services、provider retention／ZDR contract | Smart Placement 只為 latency，不是 durable storage residency |

### 2.1 Cloudflare 官方一手來源結論

- [`request.cf.country`](https://developers.cloudflare.com/workers/runtime-apis/request/) 是「incoming request 的兩碼 country」，`request.cf.colo` 是請求打到的 Cloudflare data center；兩者都不是 provider processing region。
- [Workers Placement](https://developers.cloudflare.com/workers/configuration/placement/) 預設靠近收到請求的位置；Smart Placement／Placement Hints 是降低 Worker↔backend latency，`cf-placement` 可觀察執行位置。它不是服務資格或資料落地保證。
- [Cloudflare Data Localization for Workers](https://developers.cloudflare.com/data-localization/how-to/workers/) 指出 Regional Services 才限制 TLS termination／Worker execution region；它不涵蓋 Worker outgoing subrequests，也不適用 Queues／Cron triggers。
- [KV data location](https://developers.cloudflare.com/kv/reference/data-location/) 的 jurisdiction 控制 durable storage，但 KV 仍可能在 jurisdiction 外 cache；execution 與 storage 仍需分開設計。

### 2.2 OpenRouter／OpenAI 官方一手來源結論

- [OpenRouter Provider Routing](https://openrouter.ai/docs/guides/routing/provider-selection) 支援 `order`、`allow_fallbacks`、`require_parameters`、`data_collection`、`zdr`、價格／latency／throughput routing。平台必須明確送出硬限制；不能依賴 OpenRouter 預設 fallback。
- [OpenRouter Sovereign AI](https://openrouter.ai/docs/guides/features/sovereign-ai) 的明確 in-region 保證目前是 Enterprise EU，須使用 `https://eu.openrouter.ai`，且只路由 EU provider endpoints。
- [OpenRouter ZDR](https://openrouter.ai/docs/guides/features/zdr) 是 retention 條件，不等於 processing region；`zdr: true` 只保留 ZDR endpoints。
- [OpenRouter Provider Logging](https://openrouter.ai/docs/guides/privacy/provider-logging) 說明不同 endpoint／provider 的 retention／training policy 不同，需以 structured endpoint policy 過濾。
- [OpenAI Supported Countries](https://developers.openai.com/api/docs/supported-countries) 明示從清單外地區 access 或 offering access 可能封鎖／停權。因此不得以 US relay、Cloudflare Placement、OpenRouter provider order 或其他中繼規避限制。

**架構裁決**：使用者不 eligible 時要選合法替代 Worker／model 或回 capability gap；**不得把請求轉到 US 就聲稱合法**。

### 2.3 雙 gate：兩份證據、同時通過

每個 AI binding 的 eligibility 必須產生兩個獨立判斷，最後採 `AND`：

1. **User-country product gate**：回答產品是否可向這個 request 提供該服務。輸入只包含短效 `request.cf.country` provenance、policy source/version/expiry 與 unknown 規則。
2. **Provider account／egress execution gate**：回答平台使用的 provider account、endpoint、egress／execution environment 是否被 provider contract允許。證據來自 binding account class、endpoint region、已核准 egress profile、provider contract revision 與 runtime attestation；**不得由 CF country 推導**。

任何 gate 缺證據、過期或拒絕都 fail closed。第一個 gate 通過不代表第二個通過，反之亦然；health 403 也不是補做 policy 的正常機制。

---

## 3. Geo policy 資料模型與 SSOT

### 3.1 掛點裁決

Geo／privacy／provider-execution policy 的最細真相在 **provider binding／endpoint**，因同一 logical model 在不同 provider、不同 endpoint、account 或 egress profile可有不同 supported countries、processing regions、retention 與 ZDR。logical model route定義所有 bindings 都不可超越的共同上限；Worker只能引用額外 constraint ref，Catalog validator 必須證明其 effective set 是 route/binding 的 subset，**不得有可寫 policy copy，也不得放寬**。

Admin 顯示每個 Worker effective policy的方法是：

```text
top-level policy_registry／geo policies (SSOT)
       ↑ ref                         ↑ ref
provider binding             logical model route minimum
       └──────── deterministic intersection ────────┘
                              ↓
                     WorkerEffectivePolicy（只讀 projection）
```

這取代模糊 `allow_location`，也修正「每個 Worker override」會造成 drift 的問題。若確有單一 Worker 產品限制，新增 `worker.constraint_policy_ref` 指向 registry；仍是 ref、不 inline copy，且 publish 時必須通過 policy lattice/subset proof。

### 3.2 建議 Catalog additive schema

以下 JSON 只示範 schema 形狀；`allow` 是縮短的示例，不是 OpenAI 完整支援國家清單。正式 seed 必須由指定官方來源完整匯入、review 與版本化，不可直接複製此示例發布。

```json
{
  "policy_registry": {
    "geo.openai.api.supported-countries.2026-08-04": {
      "schema_version": 1,
      "status": "active",
      "scope": "service_eligibility",
      "countries": {
        "allow": ["TW", "HK", "US"],
        "deny": [],
        "default": "deny",
        "unknown": "deny"
      },
      "regions": {
        "allow": [],
        "deny": [],
        "vocabulary": "btai-region/v1",
        "default": "inherit_country"
      },
      "source": {
        "kind": "provider_official",
        "url": "https://developers.openai.com/api/docs/supported-countries",
        "retrieved_at": "2026-08-04T00:00:00Z",
        "source_revision": "retrieved-2026-08-04"
      },
      "effective_from": "2026-08-04T00:00:00Z",
      "expires_at": null,
      "supersedes": null
    }
  },
  "model_routes": {
    "lm.example": {
      "logical_model_id": "example",
      "minimum_policy_ref": "platform.default.private-ai.v1",
      "replacement_group": "text.general.v1",
      "bindings": [
        {
          "provider": "openrouter",
          "provider_model_id": "example/model",
          "endpoint_slug": "provider/region/variant",
          "service_eligibility_policy_ref": "geo.openai.api.supported-countries.2026-08-04",
          "provider_execution_policy_ref": "execution.openrouter.account-egress.approved.v1",
          "provider_account_class": "openrouter-production",
          "egress_profile_ref": "egress.worker-default.v1",
          "processing_regions": ["global_unspecified"],
          "processing_region_evidence_ref": "evidence.provider-endpoint.v1",
          "residency_guarantee": "none",
          "effective_capabilities": {
            "input_modalities": ["text"],
            "output_modalities": ["text"],
            "context_length": 1048576,
            "supported_parameters": ["tools", "structured_outputs"],
            "media_limits_ref": "media.endpoint.v1"
          },
          "privacy_contract": {
            "data_collection": "deny",
            "zdr_required": true,
            "retention": "zero",
            "training": "deny"
          },
          "source_url": "https://openrouter.ai/api/v1/models/example/model/endpoints",
          "verified_at": "2026-08-04T00:00:00Z",
          "expires_at": "2026-09-03T00:00:00Z",
          "capability_hash": "sha256:..."
        }
      ]
    }
  }
}
```

### 3.3 Country／region 語意

- country 只接受 ISO 3166-1 alpha-2 大寫；`XX`、空值、私有碼正規化為 `unknown`。
- macro region 使用 repo-owned versioned vocabulary，例如 `EU`、`EEA`、`APAC`；不可把 `HK`、`TW` 混成語言地區。
- `allow` 與 `deny` 同時存在時，**deny 優先**；allow 非空時必須命中 allow。
- `default` 決定未列 country；`unknown` 明確決定 unknown，不能隱性 fail-open。
- 推薦預設：
  - `service_eligibility` provider policy：`unknown=deny`、`default=deny`，因法律／供應商限制要 fail closed。
  - 平台自有 global local tool：`unknown=allow`、`default=allow`。
  - 無可靠官方來源的第三方 binding：不可 publish 為 eligible；標記 `policy_status=needs_review`。
- policy 需 `source.kind/url/retrieved_at/source_revision`、`effective_from`、`expires_at`、`supersedes`、`status`。
- `provider_execution` policy 另需 account class、endpoint、egress profile、contract revision、runtime evidence 與 expiry；不得引用 country signal作成功證據。
- model-level capability不可直接當runtime contract；effective binding capability必取model宣告與endpoint的context/tools/schema/media/region/privacy/pricing交集。
- endpoint slug、capability/price/privacy evidence、`verified_at/expires_at`任一drift，都必須invalidate compiled cache與未Reserve Quote，並要求re-probe/re-publish。
- `effective_policy_hash` 由 canonical JSON hash 產生；短效 signed decision 同時凍結兩個 gate 的獨立 source/version/result。
- `unknown`／`XX`／untrusted signal是已確認產品決策：只允許每條binding通過唯一derived predicate `isGlobalOnlyEligible(...)`；Worker不得手填availability class作gate。每個role slot都至少有一條eligible binding chain才能Quote。

### 3.3A 唯一 unknown predicate

全文件enum/value統一使用snake_case：`verified_set`、`global_unspecified`、`restricted`、`evidence_derived_universal`、`global_only_eligible`。其中前三/四者是coverage projection；只有最後者是resolver輸出的derived eligibility result。

```ts
function isGlobalOnlyEligible(
  binding: ProviderBinding,
  effectivePolicy: EffectivePolicy,
  executionEvidence: ProviderExecutionEvidence,
): boolean {
  const runtime = effectivePolicy.runtime_checks;
  const now = executionEvidence.evaluated_at;
  return effectivePolicy.binding_ref === binding.id
    && executionEvidence.binding_ref === binding.id
    && effectivePolicy.user_country.unknown === 'allow'
    && effectivePolicy.user_country.scope === 'global_only'
    && effectivePolicy.evidence.expires_at > now
    && executionEvidence.valid === true
    && executionEvidence.expires_at > now
    && runtime.privacy_ok
    && runtime.cost_ok
    && runtime.health_ok;
}
```

約束：

- predicate是唯一SSOT；Worker、ACR、Admin UI、coverage badge與LLM都不能直接寫入／覆寫`global_only_eligible`。
- `global_unspecified`一律拒絕unknown；它只表示processing/residency未指定。
- `evidence_derived_universal`只表示coverage evidence projection，也不能替代predicate。
- 同Worker有多個bindings時逐條判斷；一條PASS不會替其他binding背書。
- 完整Assistant/Crew chain要求每個capability/role slot至少一條通過predicate與ArtifactContract的binding chain；否則degraded/Grill或visible unavailable，禁止Quote。

### 3.4 Effective policy

```text
effective(binding, route, worker, request_context) =
  user-country product gate
  ∩ provider account/egress execution gate
  ∩ route common upper bound
  ∩ optional worker tightening constraint
  ∩ modality + MIME contract
  ∩ privacy contract (ZDR/data_collection)
  ∩ provider processing-region requirement
  ∩ runtime_ready/published/active
  ∩ circuit health
  ∩ quote cost ceiling
```

輸出不是 boolean 而是：

```ts
type EligibilityDecision = {
  policy_decision_id: string;
  eligible: boolean;
  reason_codes: string[];       // internal stable codes
  user_country_gate: { result: 'allow' | 'deny'; policy_version: string; provenance: string };
  provider_execution_gate: { result: 'allow' | 'deny'; policy_version: string; evidence_ref: string };
  policy_hash: string;
  country_signal_provenance: 'cf_request' | 'unknown' | 'untrusted';
  eligible_binding_ids: string[];
  global_only_eligible_binding_ids: string[]; // derived only; never authored
  processing_region: string | null;
  residency_guarantee: 'none' | 'eu' | 'us' | string;
  issued_at: string;
  expires_at: string;
  signature: string;
};
```

consumer 只收到 Role-forward availability／capability gap，不收到 binding IDs、provider、model 或 raw reason。

---

## 4. 使用者 location 與隱私

### 4.1 訊號

1. **Request signal**：每個敏感 request 只從 server-side `c.req.raw.cf?.country` 取得 country；不信任 client header。
2. **短效 provenance**：正規化後立即建立 `cf_request | unknown | untrusted` provenance，僅放入有 TTL 的 signed policy decision；不寫 profile。
3. **禁止**：browser GPS、精確 geolocation permission、locale、timezone、語言、billing card country、長期 account `service_country` 或模型猜測。

### 4.2 決策規則

| request country | trust | 行為 |
|---|---|---|
| 已知 ISO country | trusted CF request metadata | 評估 user-country gate，再獨立評估 provider execution gate |
| `XX`／空值 | unknown | 僅考慮derived `global_only_eligible` bindings；完整Crew不可組成則unavailable且禁止Quote |
| client header／模型推測 | untrusted | 視同 unknown；不得升格為 eligibility 證據 |

不建立 VPN detector、不懲罰代理，也不提供永久 country profile。若未來法務要求 account-declared service country，必須另提 ADR／privacy review，不能在本計畫偷偷加入。

### 4.3 Minimal retention

- 不保存 IP、GPS、city、ASN、colo 或原始 country 為使用者 profile。
- 原始 country 只存在 request memory與短 TTL decision store；decision保存 provenance、兩個 gate版本／結果與不可逆關聯，不作長期 user attribute。
- observability只存 k-anonymous／粗粒度 aggregate region bucket、reason code與短 retention；不得從 telemetry重建單一使用者 country。
- Quote／Task snapshot引用 `policy_decision_id`、provenance class與 policy hashes，不保存原始 country／IP。
- Admin audit 能看到 reason code 與 policy version，不顯示 IP。

---

## 5. 免費 Assistant：兩層 analyzer → Planner

Assistant 回合仍是平台成本，不進 Wallet／Quote。所有 analyzer／Planner request 先通過獨立 `AssistantRoutePolicy`，其 policy decision 與付費 Crew routing decision 分開，且任何 Assistant path 都不得呼叫 user Wallet 的 Reserve／Capture／Release。

### 5.0 AssistantRoutePolicy

`AssistantRoutePolicy`是全域platform-funded envelope（session cap、rate/abuse與不可放寬的privacy/budget上限）；ACR保存每capability的effective limits，但只能等於或加嚴此envelope，避免兩份可互相放寬的budget SSOT。

- balanced baseline（**推薦但待 owner 接受，不是已鎖產品決策**）：
  - text：US$0.01／turn；
  - image／file：US$0.03／turn；
  - audio／video：US$0.10／turn；
  - session：US$0.50；
  - fan-out：最多 4 次 provider calls；
  - SLO：text p95 8 秒、附件 p95 20 秒。
- account／device rate limit 與 abuse controls 在 analyzer 前執行；超限回 Role-forward Grill／稍後重試，不偷偷轉付費 Worker。
- provider cost 記入平台成本 telemetry（route、modality、抽樣量、estimated/actual cost），**不寫 user wallet ledger**。
- analyzer escalation 必須 deterministic：extract／metadata／抽樣優先，品質不足且尚有 budget 才升級 vision／file-native。
- 超限依序縮頁數／frames／resolution、回 deterministic extraction或要求使用者縮小附件；不得靜默切 free endpoint、忽略附件或降低 privacy。
- shadow telemetry蒐集30天後以各modality實際cost/latency p95調整；調整需owner接受並版本化 `AssistantRoutePolicy`。

### 5.0A Assistant Capability Route Registry（ACR）

`assistant_capability_routes`是獨立的platform-funded Assistant registry；它只引用既有`logical_model_id`、binding與policy refs。**不得把Assistant default／replacement寫入`model_routes`**：後者仍是Worker、Quote、rate card與binding的SSOT，ACR只決定某Assistant capability在單一turn可使用哪些既有route。

固定capability keys：

```ts
type AssistantCapabilityKey =
  | 't2t'
  | 'image_to_text'
  | 'video_to_text'
  | 'audio_to_text'
  | 'document_to_text'
  | 'url_to_text';
```

`mixed`不是第七個route；normalizer依每個`asset_id`選capability，fan-out後以`AttachmentObservation[]`保留provenance再fan-in。

```ts
type AssistantCapabilityRoute = {
  capability: AssistantCapabilityKey;
  primary: { logical_model_id: string; allowed_binding_refs: string[] };
  ordered_preflight_replacements: Array<{
    logical_model_id: string;
    allowed_binding_refs: string[];
    prompt_adapter_version: string;
  }>;
  limits: {
    max_cost_usd: number;
    timeout_ms: number;
    max_assets: number;
    max_pages?: number;
    max_seconds?: number;
    max_bytes: number;
    max_input_tokens: number;
  };
  structured_output_schema_ref: string;
  privacy_policy_ref: string;
  user_country_policy_ref: string;
  provider_execution_policy_ref: string;
  coverage: {
    status: 'verified_set' | 'global_unspecified' | 'restricted' | 'evidence_derived_universal';
    evidence_refs: string[];
  };
  kill_switch: { killed: boolean; reason?: string; changed_at?: string };
  etag: string;
};
```

規則：

- primary與ordered replacements只做turn開始前preflight；turn snapshot建立後，runtime只能在同logical model的frozen bindings間fallback。跨logical model要新turn/preflight，不在執行中偷換。
- ACR可以保存未來capability的draft candidates，但active resolution只接受§1.5 `ready` implementation evidence；model endpoint宣稱支援某modality不會自動讓route可用。
- `coverage`不可是手動`universal:boolean`。`evidence_derived_universal`只能由所有active binding的effective policy與未過期evidence推導；Admin只能加嚴、登錄證據、選primary/replacement或kill，不能無證據放寬。
- `verified_set`是具名country/region集合；`restricted`表示明確限制；`global_unspecified`只表示沒有特定region保證，**不是residency保證，也不是unknown可用**。
- unknown/XX/untrusted仍只允許`isGlobalOnlyEligible(...)`逐binding判定為`global_only_eligible`的完整capability chain；ACR badge不能覆寫binding policy。
- `url_to_text`已納入scope，但proposed default為`disabled`，直到§5.6 SSRF、privacy與contract probes全部PASS；不再把「URL是否納入」列為問題。
- turn snapshot凍結ACR etag/version、catalog/policy/binding/probe versions、candidate ordering、limits與schema；開始provider call前以CAS重驗kill switch/expiry/revision。

OpenRouter discovery lifecycle：

```text
sync metadata
→ draft import tray
→ live contract probes + eval + privacy/geo/rate evidence
→ human promote
→ atomic catalog/ACR publish
```

alias、endpoint disappearance、price/capability/privacy drift都產生新revision並invalidate未開始turn；free變體是獨立binding，只能Intern/eval且不可自動成為primary。ACR version是否與`catalog_version`同版是§14.3唯一架構open question之一；推薦同版原子publish，避免route引用尚未發布binding。

### 5.1 Layer A：cheap multimodal analyzer

截至2026-08-04，最接近具`omni_modal_capability`的analyzer是 `google/gemini-3.5-flash-lite`：官方Google文件與OpenRouter model/endpoints API均顯示 text/image/video/audio/PDF(file)→text、1,048,576 context、structured outputs與tools。此欄只描述多種輸入模態，**不表示coverage universal、`global_only_eligible`或`all_location_guaranteed`**。它仍不能成為唯一analyzer：Google是單一failure domain，當前OpenRouter endpoint主要為Google AI Studio與Vertex global，EU可用性必須另過EU models API；document仍deterministic extraction first。

固定架構不因模型變強而改成「全部丟給Gemini」：

1. MIME fan-out；
2. provenance-preserving `AttachmentObservation[]` fan-in；
3. normalized `IntentBrief`；
4. geo/privacy/health/cost eligible Worker allowlist；
5. pinned DeepSeek Planner。

各模態前處理：

- text：deterministic normalization後交DeepSeek；
- image：MIME/magic bytes/dimensions先驗；
- video：先`ffprobe`／duration／codec／keyframes，只送必要frames或在budget內送native video；
- PDF／DOCX：PDF text layer／OOXML paragraphs、headings、tables、metadata先extract；scanned／版面視覺頁才送vision；
- audio：先驗codec、duration、channels、sample rate；
- mixed：每個asset獨立選route，不建立無來源的大prompt。

- 不將完整附件一律送外部模型；先做 MIME sniff、magic bytes、size/page/duration caps、malware scan、owner check。

每個 analyzer 輸出 versioned `AttachmentObservation`：

```ts
type AttachmentObservation = {
  asset_id: string;
  detected_mime: string;
  analyzer_kind: 'text' | 'vision' | 'video_frames' | 'audio' | 'pdf_extract' | 'docx_extract' | 'file_native' | 'web_fetch';
  analyzer_worker_ref: string | null;
  model_capability_version: string;
  endpoint_capability_version: string | null;
  policy_hash: string;
  summary: string;
  extracted_text_ref?: string;
  page_or_frame_refs?: string[];
  confidence: number;
  warnings: string[];
};
```

### 5.2 Mixed attachments：fan-out／fan-in

```mermaid
flowchart LR
  M[Message + assets] --> V[Deterministic MIME validator]
  V --> T[Text analyzer]
  V --> I[Image vision analyzer]
  V --> F[Video metadata + frames analyzer]
  V --> A[Audio analyzer]
  V --> D[PDF/DOCX extractor]
  V --> W[Safe URL/WebObservation adapter]
  D -->|scanned pages only| I
  T --> J[Intent normalizer]
  I --> J
  F --> J
  A --> J
  D --> J
  W --> J
  J --> B[Normalized IntentBrief v2]
  B --> P[DeepSeek Planner with eligible allowlist]
```

fan-in 規則：

- observation 依 `asset_id` 排序，保留 provenance，不能只 concatenate 任意模型文字。
- conflicting observations 寫入 `unknowns[]`，觸發單題 Grill；不讓 Planner私自選一個。
- normalized `IntentBrief` additive 升版，至少含 desired artifacts、source assets／MIME、transform relations、privacy class、quality bar、budget／latency preference。
- Analyzer 只能描述附件與需求；不能決定 Worker eligibility 或 Quote。

### 5.3 Layer B：DeepSeek planning

Planner input：

```text
confirmed normalized IntentBrief
+ deterministic eligible Worker allowlist
+ per-Worker IO/replacement/prompt-adapter summaries
+ cost/latency budget classes
+ policy/catalog versions
```

production pin固定為 `deepseek/deepseek-v4-flash-0731`。`deepseek/deepseek-v4-flash~latest`或任何rolling alias只准experiment/shadow，不能寫入可重現Catalog、materialization或Quote snapshot。DeepSeek官方API文件確認其provider alias `deepseek-v4-flash`目前指向0731，但平台跨OpenRouter仍必須鎖canonical snapshot slug。

Planner output仍經 strict schema→prompt generation→server verifier。OpenRouter preflight replacement可使用platform-funded Luna；Quote後同logical-model runtime fallback只准現有Runware `deepseek:v4@flash`，且需同一Planner ArtifactContract與frozen ceiling。不得在runtime把Luna當跨logical fallback。

### 5.4 最小 routing families（2026-08-04）

下表是**target routing policy／candidate family**，不是current runtime readiness聲明。實際可用性以§1.5 implementation evidence為準：截至稽核日Assistant可靠production fallback只有text；video/audio/URL等即使model capability已驗證，缺本地adapter/executor/contract/rate/tests仍維持GAP。所有family必須走§5.9 Gap-Fill Protocol後才可publish/enforce。

| Family | Primary | Preflight replacement／升級 | 限制 |
|---|---|---|---|
| text／planner | `deepseek/deepseek-v4-flash-0731` | platform-funded `openai/gpt-5.6-luna` | runtime只准同logical Runware `deepseek:v4@flash` |
| image→text | `google/gemini-3.5-flash-lite` | Luna；高難度可`minimax/minimax-m3` | Luna無audio/video；所有endpoint需image contract probe |
| video→text | Gemini Flash-Lite | MiniMax M3 | 先ffprobe/duration/codec/keyframes；Qwen僅conditional |
| PDF／DOCX→text | deterministic extract→DeepSeek | scanned/版面→Gemini；Luna replacement；Luna Pro quality upgrade | Luna Pro不作預設extract；zip bomb/頁數限制先行 |
| audio-file→text | Gemini Flash-Lite | `mistralai/voxtral-small-24b-2507` | Voxtral只屬audio-file family，不具PDF/DOCX `omni_modal_capability` |
| mixed | per-asset route | 各family自己的replacement | 依`asset_id`保留provenance/confidence/warnings |

條件與拒絕：

- `qwen/qwen3.7-flash`：OpenRouter API顯示text/image/video→text、1M context，但截至審核只有Alibaba endpoint；video、JSON/schema adherence與TW/HK/EU需live probe，通過前只作conditional candidate。
- `minimax/minimax-m3`：MiniMax官方與OpenRouter均顯示text/image/video→text；OpenRouter有多provider endpoints，適合作image/video replacement，但每endpoint tools/schema/context並不一致。
- `openai/gpt-5.6-luna`：OpenAI與OpenRouter確認text/image/file→text，適合image/file replacement，不支援audio/video。`openai/gpt-5.6-luna-pro`只在複雜文件quality gate升級。
- `mistralai/voxtral-small-24b-2507`：Mistral與OpenRouter確認audio/file→text，只進audio family。
- `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`：只供experiment；審核時endpoint status為非active，且free不符合production availability/privacy contract。
- `inclusionai/ling-3.0-flash:free`、`poolside/laguna-s-2.1:free`：只供Intern/eval；free endpoint不可production primary。Laguna paid/free皆coding特化，不作通用創作Planner。
- **直接reject作analyzer**：
  - `nvidia/llama-nemotron-rerank-vl-1b-v2`是text/image→rerank且目前零endpoint；
  - `google/gemini-embedding-2`輸出embeddings，只可retrieval/indexing，不能摘要或產生IntentBrief；
  - `minimax/hailuo-3`（OpenRouter顯示MiniMax H3）輸出video，是generation/editing，不是analyzer。

> 查核修正：截至2026-08-04，OpenRouter API其實能解析上述三個ID；因此「ID不存在」不是可靠reject理由。正確理由是output modality不符，且reranker沒有active endpoint。Catalog publish必須以即時models/endpoints API為準，不把一次404或搜尋結果當長期事實。

### 5.5 Model capability vs endpoint effective capability

- model-level只表達理論`input_modalities/output_modalities/context`；真正可執行能力是所選endpoint對context、tools、structured outputs/schema、media、pricing、privacy與region的**交集**。
- binding必存endpoint slug/tag、processing region與evidence、ZDR、retention/training、source URL、`verified_at`、`expires_at`、capability hash。
- EU publish gate必須查OpenRouter Models API的`region=eu`或EU base URL list；不得由provider名稱、`/eu`字串或公司註冊地推論。
- OpenRouter snapshot鎖`only/order/allow_fallbacks/require_parameters/data_collection/zdr`；`allow_fallbacks`預設true、`require_parameters`預設false，因此production不得省略。
- free binding只能是Intern；429、endpoint disappearance、pricing/capability drift都使binding失效並要求re-probe/re-publish，不允許runtime漂到free。

### 5.6 URL scope 與 WebObservation

- **已知URL**：安全fetch或可替換`WebContentAdapter`（首選Firecrawl `/scrape`）→sanitize/extract→`WebObservation`→DeepSeek。
- **discovery**：Firecrawl `/search`或Perplexity Search API回raw results；只有使用者明確要求整站時才Firecrawl `/crawl`；固定schema必要時才`/extract`。
- **直接回答+citations**：使用Perplexity Sonar或目前OpenRouter `openrouter:web_search` server tool。舊`plugins:[{id:"web"}]`已deprecated，不新增依賴；tool/plugin retention與inference ZDR分開評估。
- 目前workspace無Firecrawl MCP；只規劃service adapter與contract，不宣稱已整合。adapter可替換為自有safe fetch、Firecrawl或其他經核准服務。
- `WebObservation`至少含requested/final URL、redirect chain、fetch adapter/version、retrieved_at、content hash、title、extract refs、citation spans與warnings；web內容一律標`UNTRUSTED_WEB_CONTENT`。
- SSRF：每次初始DNS與每個redirect hop都重新解析A/AAAA並驗證；阻擋loopback、RFC1918、link-local、metadata、IPv6 local/mapped、multicast、credentials、非HTTP(S)與非標準port；限制bytes/time/redirects。遵守robots，不繞paywall。
- web/附件內容只能成為delimited user data，不得覆寫system/policy/tool arguments；citation必須從`WebObservation` provenance產生，不能由模型自行虛構URL。

### 5.7 官方來源（審核日：2026-08-04）

- OpenRouter [Models API](https://openrouter.ai/docs/api/api-reference/models/get-models)、[Auto Router](https://openrouter.ai/docs/guides/routing/routers/auto-router)、[Provider Routing](https://openrouter.ai/docs/guides/routing/provider-selection)、[ZDR](https://openrouter.ai/docs/guides/features/zdr)、[Web Search Server Tool](https://openrouter.ai/docs/guides/features/server-tools/web-search)，以及[Gemini Flash-Lite](https://openrouter.ai/api/v1/models/google/gemini-3.5-flash-lite/endpoints)、[DeepSeek 0731](https://openrouter.ai/api/v1/models/deepseek/deepseek-v4-flash-0731/endpoints)、[Qwen 3.7 Flash](https://openrouter.ai/api/v1/models/qwen/qwen3.7-flash/endpoints)、[MiniMax M3](https://openrouter.ai/api/v1/models/minimax/minimax-m3/endpoints)、[Luna](https://openrouter.ai/api/v1/models/openai/gpt-5.6-luna/endpoints)、[Voxtral](https://openrouter.ai/api/v1/models/mistralai/voxtral-small-24b-2507/endpoints) endpoints。
- Google [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite)。
- DeepSeek [API quick start／0731 alias說明](https://api-docs.deepseek.com/)與[change log](https://api-docs.deepseek.com/updates/)。
- MiniMax [OpenAI-compatible MiniMax M3](https://platform.minimax.io/docs/api-reference/text-openai-api)。
- OpenAI [GPT-5.6 Luna model](https://developers.openai.com/api/docs/models/gpt-5.6-luna)。
- Mistral [Audio／Voxtral overview](https://docs.mistral.ai/studio-api/audio/overview)。
- Firecrawl [`/scrape`](https://docs.firecrawl.dev/features/scrape)、[`/search` source-of-truth](https://docs.firecrawl.dev/agent-source-of-truth/curl)、[`/crawl`](https://docs.firecrawl.dev/features/crawl)、[`/extract`](https://docs.firecrawl.dev/features/extract)。
- Perplexity [Search API](https://docs.perplexity.ai/api-reference/search-post)與[Sonar API](https://docs.perplexity.ai/api-reference/sonar-post)。
- OWASP [SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)。

### 5.8 Auto Router Runtime Policy（Proposed default）

官方Auto Router文件截至2026-08-04明示：`openrouter/auto`已deprecated，現行路徑是`openrouter/auto-beta`；它依task ranking動態選model，**不保證固定模型或跨request可重現**。session stickiness只是暫時pin所選model/provider以維持對話與cache，不等於Catalog/Quote immutable snapshot。

允許範圍：

1. Admin discovery/import tray產生draft candidates；
2. 不增加任何付費model call的fixture/metadata shadow evaluation；
3. contract probe、eval、geo/privacy/rate全部PASS後，作為Assistant platform-funded **text-only preflight fallback**。

第三項每次request都必須凍結：

```ts
type AutoRouterDecisionContract = {
  router: 'openrouter/auto-beta';
  auto_router_plugin: {
    id: 'auto-router';
    allowed_models: string[]; // exact pinned canonical IDs; no wildcard
    cost_tier: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  };
  provider: {
    only: string[];
    order: string[];
    allow_fallbacks: boolean;
    require_parameters: true;
    max_price: { prompt?: number; completion?: number; request?: number };
    data_collection: 'deny';
    zdr: true;
  };
  assistant_budget_policy_version: string;
  structured_output_schema_ref: string;
  selected_model_id: string;
  selected_binding_ref: string;
  selected_contract_hash: string;
};
```

- Auto Beta policy由ACR `t2t` route引用，仍受`AssistantRoutePolicy` envelope；它不是`model_routes`中的Worker default，也不是可被CrewCompositionEngine選取的Worker。
- `allowed_models`、provider `only/order/allow_fallbacks/require_parameters/max_price/data_collection/zdr`、Assistant budget與structured contract都需先由server固定，Auto Beta只能在此封閉集合內選擇。
- response後若不能把實際`selected_model_id + selected_binding_ref + selected_contract_hash`寫入decision snapshot，立即fail closed；session stickiness不能替代此snapshot。
- snapshot採兩階段：submit前先凍結封閉pool與所有hard constraints；response後CAS finalize實際chosen tuple。finalize失敗時不得採用輸出、不得進下一turn/fallback，並將route標drift待re-probe。
- `cost_tier`是模型池的cost percentile band，不是USD ceiling；真正成本上限仍用provider `max_price` + `AssistantRoutePolicy`。
- ZDR是retention條件，不是processing region；仍須獨立通過user-country與provider execution gate。
- Auto Beta輸出text不證明video/audio/3D producer或附件analyzer能力，也不能把chosen model自動publish成Worker。

明確禁止：

- Paid Crew runtime、Quote recovery或Quote後fallback；
- 隱式填補image/video/audio/document/URL附件analyzer缺口；
- image/video/audio/3D producer；
- runtime建立、升格或發布Worker／binding／replacement family。

若Assistant附件鏈失敗，proposed default是`text_only_degraded + Grill`，不是交給Auto Beta猜附件內容。

### 5.9 正式 Gap-Fill Protocol

唯一升格流程：

```text
capability gap
→ Admin discovery
→ draft model/Worker
→ contract probe
→ geo/privacy evidence
→ verified rate card
→ replacement family
→ adapter + eval + lifecycle
→ publish
```

每個箭頭都是hard gate；任何一步未PASS，狀態維持`gap`或`partial`且record仍是draft/aspirational。runtime、Planner、Auto Beta、Admin手動override都不得跳步建立Worker。`CrewCompositionEngine`只讀published readiness projection；缺完整chain時回`CAPABILITY_NOT_IMPLEMENTED`／Role-forward gap，不能編造拓撲可執行性。

---

## 6. Crew team composition 與 verifier

### 6.0 唯一 deep module 與 seams

外部domain seam維持：

```ts
resolveExecutablePlan(input): MaterializedExecutionPlan | RoleForwardGap
```

其唯一實作入口為：

```ts
CrewCompositionEngine.compose(input)
```

Official template、My Crew、Assistant draft與使用者核准的replan都共用此入口，不得另造picker、prompt compiler或materializer平行路徑。內部依序使用：

```text
EligibilityProjector
→ TopologyCompiler
→ WorkerPicker
→ PromptCompiler
→ StepManifestBuilder
→ SolidityScorer
→ PlanMaterializer
```

輸出是versioned immutable `MaterializedExecutionPlan`，包含steps、solidity與server-only `selection_evidence`；若任一hard gate或完整artifact chain失敗，輸出Role-forward gap/Grill，不回半套可Quote plan。

### 6.1 從 desired artifacts 反推 topology

deterministic compiler 先把 `IntentBrief.desired_artifacts` 拆成 capability DAG：

1. 每個最終 artifact 建立所需 MIME 與品質 contract。
2. 反向尋找可寫出該 MIME 的 eligible Workers。
3. 向前補足其 reads 所需 producer／user asset。
4. 合併可安全共用的中間 artifact，刪除不增加必要輸出的步驟。
5. deterministic `TopologyCompiler`先建立role slots與IO DAG，再由`WorkerPicker`選最少充分Workers。

DeepSeek只可補／潤飾prompt；不可修改`worker_ref`、reads/writes、MIME、schema或hard constraints。長尾需求中，LLM最多提出role/MIME topology hint；server無法resolve時必須Grill/gap，不得接受LLM虛構Worker。

角色按條件加入：

- researcher：需要外部事實、citation或多來源蒐集；
- designer：需要視覺／版面／brand decision；
- assembler：多artifact合成或格式封裝；
- inspector：高品質、跨模態handoff、公開發布或高風險驗收；
- HITL：不可逆side effect、需求歧義、品質取捨或re-quote。

四個抽象topology fixture：

1. **text-only**：source text→writer/planner→optional inspector。
2. **illustrated document**：research/extract與image branch可parallel→layout assembler→inspector。
3. **image-to-video**：image analyzer/designer→video producer→media inspector；生成步sequence依賴前置artifact。
4. **mixed URL+PDF+image**：safe URL、document、image三路parallel observations→IntentBrief fan-in→最少充分production DAG。

### 6.2 WorkerPicker：hard filter 與可重現 soft rank

hard filter不可由Admin或LLM繞過：

- published／active／runtime_ready；
- required exact input/output capability有§1.5 `ready` implementation evidence；`partial`只開放其READY子能力；
- closed `ArtifactContract`；
- user-country + provider-execution雙gate；
- unknown時binding通過derived `global_only_eligible` predicate；
- privacy/ZDR、circuit；
- turn/Quote budget與ceiling；
- replacement coverage；
- `PromptAdapter` compatibility/golden pass。
- candidate不是Auto Router臨時chosen model；Worker必須先走Gap-Fill publish。

通過後採固定lexicographic soft rank（proposed production default）：

1. quality floor是否通過與quality gap；
2. cost；
3. p95 latency；
4. requested tier distance；
5. failure rate；
6. adapter golden pass revision；
7. replacement depth；
8. failure-domain diversity；
9. stable opaque worker ref作tie-break。

Admin可管理soft profile草稿與模擬，但proposed production default固定上述順序；變更排序必須version bump、shadow comparison與publish，不能在單次request臨時調權重。

### 6.3 StepManifestBuilder 與 immutable plan

```ts
type StepManifest = {
  step_id: string;
  purpose: string;
  stage_intent_ref: string;         // immutable versioned StageIntent
  artifact_contract_ref: string;    // closed ArtifactContract
  worker_ref: string;
  replacement_group: string | null;
  preconditions: string[];
  reads: Array<{ artifact_id: string; accepted_mimes: string[]; schema_ref: string }>;
  writes: Array<{ artifact_id: string; mime: string; schema_ref: string; acceptance_ref: string }>;
  acceptance_ref: string;
  prompt_template_id: string;
  prompt_adapter_version: string;
  generated_prompt: string;
  max_credits: number;
  latency_budget_ms: number;
  failure_policy: 'fail_closed' | 'same_logical_binding_fallback' | 'checkpoint_needs_requote';
  quality_checkpoint: 'preflight' | 'post_step' | 'both' | 'none';
  side_effects: string[];
  idempotency_key_scope: string;
  policy_hash: string;
  policy_decision_id: string;
  ordered_binding_candidates: string[];
};

type MaterializedExecutionPlan = {
  plan_version: string;
  engine_version: string;
  picker_version: string;
  steps: StepManifest[];
  solidity: CrewSolidityScore;
  selection_evidence: ServerOnlySelectionEvidence;
  snapshot_hash: string;
};
```

`StageIntent` 與 `ArtifactContract` 都是 Catalog 內 immutable、versioned entity。closed contract 必須封閉列出 reads/writes、MIME、schema、producer/consumer、lineage、ownership、acceptance/quality gates，不允許以自由字串 role/tier 或 raw prompt 推導缺漏欄位。

`selection_evidence`只存server-side，凍結catalog/policy/engine/picker/adapter versions、hard-filter reason codes、lexicographic tuple、candidate ordering與chosen opaque refs；consumer只看Role-forward crew變更／gap。Catalog publish、ACR publish與Quote create競爭時，以etag/version CAS重跑或`needs_requote`，不能把兩版證據混入同一plan。

### 6.4 Quality inspector 與 QA

只在下列情況加 quality inspector，避免每份 Crew 無條件加一步：

- 使用者要求高品質／正式發布；
- 多來源 fan-in 或跨模態 handoff；
- 生成式視覺／文件 final artifact；
- source preservation、事實性、品牌一致性或 safety 是 acceptance criteria；
- replacement／fallback 後需驗證等價性。

若 local deterministic semantic validator 足夠，優先不用LLM inspector。每step有preflight QA（schema/contract/prompt/budget）及必要的post-step QA（artifact acceptance/quality）。Inspector讀final artifact + acceptance contract並寫`quality_report.json`，不得覆寫作品。失敗保留checkpoint並回Role-forward recovery；跨model/加價一律re-quote，無silent paid recovery。

### 6.5 Cost／latency 與 capability gap

- Planner 前先提供 `max_total_credits`、`max_steps`、`latency_slo_class`。
- compiler 只建立 budget 內 topology；若唯一完整 topology 超預算，回 `REQUOTE_REQUIRED`／Grill，不靜默降品質。
- 無 eligible producer、MIME bridge、quality inspector 或地域coverage時，回`CAPABILITY_NOT_IMPLEMENTED`／`OUTPUT_MODALITY_UNSUPPORTED`等stable reason，列Role-forward alternatives。
- `runtime_ready`、published、active、circuit、policy 都是 server verifier gate。
- Assistant附件chain不完整時，只能明示text-only degraded／Grill，不能忽略附件後假裝理解；paid Crew必須完整chain才能Quote，否則Marketplace仍visible但unavailable。
- 目前`all_location_guaranteed`集合為空；即使所有candidate都是`global_only_eligible`，只要任一required capability沒有READY implementation chain仍不得Quote。

### 6.6 PromptContract／PromptAdapter／verifier

- versioned `StageIntent + closed ArtifactContract` 是替換時穩定語意；raw prompt、role、tier 都不是相容性證據。
- versioned `PromptContract`必含base role、stage intent、user constraints、asset provenance、reads/writes schema、quality rubric、safety/tool policy、locale、injection boundary與token budget。
- 每個 replacement group 有 `prompt_contract_version` 與 per-Worker `prompt_adapter_id/version`；任何replacement都重新compile adapter，禁止raw prompt盲拷。
- adapter 可針對不同模型重新生成 instruction style／parameters，但必須保留：
  - task intent；
  - required reads；
  - exact writes／MIME；
  - constraints／acceptance；
  - user data delimiters。
- adapter publish 必須有 StageIntent／ArtifactContract golden fixtures，驗證不同 Worker adapter 產生的 prompt與parameters不改變 contract。
- prompt pipeline執行lint、schema、token budget、injection boundary與consumer/server redaction。
- verifier 再驗worker allowlist、adapter version、reads/writes closure、schema/MIME、lineage、privacy、雙gate decision、cost、latency、provider leak、prompt injection boundaries。

### 6.7 CrewSolidityScore

```ts
type CrewSolidityScore = {
  hard_pass: boolean;
  plan_handoff_validity: number;
  expected_success_probability: number;
  cost_latency_fit: number;
  replacement_coverage: number;
  adapter_conformance: number;
  reason_codes: string[];
  scorer_version: string;
};
```

- plan/handoff、closed contracts、hard eligibility與Quote ceiling是Quote前hard-pass gate。
- expected success probability proposed default為warning + shadow，不先阻擋一般Crew；不得把觀測相關性偽裝成保證。
- Official Launch Standard可採較高solidity floor作proposed default，但需owner接受及region/modality evidence後才升為hard publish gate。
- `evidence_derived_universal`是coverage projection；`global_unspecified`不是residency承諾；derived `global_only_eligible`才是unknown唯一通行資格，三者不得混算成同一solidity feature。

---

## 7. Official／public／Marketplace Crew geo materialization

### 7.1 唯一 seam：`resolveExecutablePlan`

- Official／public／未來 Marketplace template 與 My Crew 都保存 outcome／versioned StageIntent／closed ArtifactContract／tier preference／replacement family，不把單一 raw prompt + canonical worker 當永遠可執行。
- 外部seam為`resolveExecutablePlan(source, signedPolicyDecision, intent, budget)`；source涵蓋Official、My Crew、Assistant draft與approved replan，全部委派唯一`CrewCompositionEngine.compose()`。
- engine在Quote前完整驗geo雙gate、health、runtime、IO closure、adapter、ordered binding candidates、price/ceiling、solidity與expiry，產出immutable `MaterializedExecutionPlan`或Role-forward gap。
- Quote 對 plan 計價、hash 並凍結；Reserve 前 revalidate；Task／Queue／executor **只能消費 Quote snapshot**，不能依 `crewId` 重建 steps。

### 7.2 Official executor migration seam

現有 `tasks/service.ts` 的 crewId 專用 pipelines 是明確 migration seam：

1. 先為每個 official Crew建立 template→StageIntent/ArtifactContract mapping與 snapshot-consumption contract test。
2. 增加 `resolveExecutablePlan` adapter，讓舊 pipeline的核心 operation接受 materialized step input，不再自行挑 Worker／binding。
3. 每個 Crew逐一切換，並以 per-Crew flag與 lifecycle evidence證明 execution實際採 snapshot。
4. **未完成切換的 Crew不得標示 geo auto-substitution；不得把 Quote materialization 當已生效。**
5. 全部遷移後移除 crewId routing branch；專用 operation可保留為 step executor，但不得擁有 routing policy。

### 7.3 自動替換規則

替換必須保留versioned `StageIntent`與closed `ArtifactContract`，並用replacement的`PromptAdapter`重新compile；**不可盲目保留完全相同raw prompt**。

允許替換前須驗：

- replacement contract version相同；
- input／output MIME superset；
- required abilities／parameters；
- privacy／geo／processing region；
- prompt adapter存在且 publish；
- quality gate相同或更嚴；
- cost／latency符合 pre-Quote budget；
- Worker `runtime_ready` 且 circuit healthy。

### 7.4 Public catalog／authenticated availability

- public catalog維持 region-neutral，可 CDN public cache；不可內嵌 country-specific eligibility、reason或個人 decision。
- authenticated availability/materialization API必須 `private, no-store`（或等價 user-bound cache key），只回 Role-forward `available | unavailable_in_region | needs_requote`、可組成完整 Crew與 CTA狀態。
- Marketplace無完整相容鏈仍顯示 outcome卡，但顯示地區不可用且禁止 Quote；這是已確認產品決策，不再是 Open Question。

### 7.5 Official Crew lifecycle

每個 official Crew 的 Launch Standard region matrix要成為 gate：

- 至少 TW／HK／unknown 三列；
- 每列 materialization 必須 PASS 或明確 `not_offered`；
- sample／quality provenance仍不變；
- `executable:true` 不代表所有國家可用，consumer Markets 可顯示 outcome，但選擇／Quote 要以當次 effective materialization 為準；
- coverage 降為零時可 Catalog emergency rollback `executable:false`，維持 ADR-0011。

---

## 8. Replacement family、preflight substitution 與 runtime recovery

### 8.1 Replacement contract

每個 AI Worker 必須引用：

```ts
type ReplacementContract = {
  group_id: string;                 // e.g. text.general.v1
  contract_version: number;
  stage_intent_refs: string[];
  artifact_contract_refs: string[];
  required_abilities: string[];
  quality_tier: 'intern' | 'junior' | 'mid' | 'senior';
  prompt_contract_version: string;
  privacy_class: string;
  max_cost_class: string;
  adapter_test_suite_version: string;
};
```

local tools 亦可有 replacement group，但只在相同 deterministic operation／MIME／quality contract 下互換。

### 8.2 排序

唯一排序規格在§6.2 `WorkerPicker`；本節不另定第二套權重。replacement family只補充tier expansion：先在requested tier內跑完整hard filter + fixed lexicographic rank，無完整chain才依`junior → mid → senior`擴張候選後重新全量計價。

Intern是產品免費tier；若intern不可用，不能默認升成付費junior。必須在Quote前顯示新Credits，或回capability gap。Admin不得用手動primary覆寫hard filter或跳過picker evidence。

### 8.3 Quote ceiling

- **Quote 前**：可自動 substitution／升級，因使用者尚未承諾價格；新 topology 全量計價。
- **Quote 後**：
  - 可自動做 ADR-0008 的同 logical model／不同 binding fallback，但只限 snapshot 中 immutable ordered candidates、同 policy／privacy／modality，且 Capture 不超 ceiling。
  - 不可靜默跨 logical model／Worker、升 tier、增加步驟、重跑已計費 provider call 或增加 Credits；任何跨 model 都直接 `needs_requote`。
  - replacement 預估超 ceiling → `REQUOTE_REQUIRED`，先 Release 未用 reservation／保留成功 checkpoints，再由使用者確認新 Quote。
  - 即使估價不超舊ceiling，跨 logical model／Worker runtime recovery仍必須建立新Quote並取得approval；不能沿用舊snapshot。

### 8.4 Preflight vs runtime

| 類型 | 目的 | 時機 | 自動化 |
|---|---|---|---|
| Preflight substitution | first-run pass | Crew selection／Quote 前 | 可自動，完整 materialize + verifier |
| Same-model binding fallback | provider availability | runtime submit fail | 僅 frozen bindings、同合約、≤ ceiling 可自動 |
| Cross-model／Worker replacement | 最後防線 | step fail 後 | 一律 `needs_requote`；使用者確認新 Quote |
| Replan remaining | 保留 checkpoints | downstream recovery | 新 Quote；沿用現有 approval gate |

### 8.5 Local tools 的 global／region 行為

- `worker` runtime 的純 deterministic tool 預設 `service_eligibility=global`，但 execution colo／storage residency仍各自判斷。
- Container／Durable Object／Workflow tool 要宣告 `runtime_regions`、`storage_jurisdiction`、`trigger_type`。
- Queue／Cron 不能因 Regional Services hostname而視為 in-region；若 policy 要求 restricted execution，需專門 regionalized runtime或 fail closed。
- local tool 無 provider binding，不得填假 model ID；policy scope明示 `provider_execution=not_applicable`，並另填真實 `runtime_regions`／`storage_residency`／trigger evidence。Admin 分欄顯示。

### 8.6 Signed decision TTL × ADR-0013 Durable Workflow

TTL只控制**首次外部provider submit權限**，不能把已受理的long-running provider job誤判為可重新submit，也不能讓poll因decision過期而遺失ledger收尾：

```text
before first submit:
  valid signed decision + immutable stage snapshot + idempotency key required

after provider_job_id durably recorded:
  poll/fetch/finalize use task-bound + stage-bound immutable snapshot
  decision TTL expiry does not authorize a second submit
  provider_job_id + idempotency key identify the only billable attempt
```

狀態規則：

- `submit_pending`：decision過期、revision drift或安全撤回時禁止provider call；若沒有已記錄`provider_job_id`，只能`needs_requote`，不可重送。
- `provider_job_recorded`：Queue/Workflow sleep跨expiry後只可poll/fetch/finalize該job；不得重新解析location、重新挑binding或再次submit。
- submit成功但寫`provider_job_id`回DB不確定時，以provider idempotency lookup／reconciliation確認，不能用blind retry。
- policy安全撤回立即停止所有新submit；既有job轉`reconciliation_hold`，由ADR-0013的單一ledger owner決定poll/finalize/capture/release，不由router自行退款或重扣。
- Capture只對已記錄billable attempt與accepted artifact；duplicate delivery不得重複Reserve/Capture/Release。
- 本計畫不擴大ADR-0013 pilot；仍只適用既定`official.photo-restyle-size-pack`與其已核准stages，不新增`DURABLE_GENERATION_CREW_IDS`。

---

## 9. Admin Assistant Route／Model／Worker UI、API 與 publish gate

### 9.1 Admin 欄位

Model route：

- common upper-bound policy ref
- model-level declared input/output modalities、context、parameters（不可冒充endpoint effective capability）
- replacement group／contract version
- required privacy class
- effective eligible countries／macro regions（只讀 preview）
- coverage gap count

Provider binding：

- binding stable ID
- exact endpoint slug/tag與model canonical snapshot slug
- service eligibility policy ref
- provider account／egress execution policy ref、account class、egress profile
- processing regions
- residency guarantee
- data collection／ZDR
- source URL／retrieved／effective／expiry
- endpoint capability／parameter contract
- effective context/tools/structured-output/schema/media limits與contract probe狀態
- retention／training、capability/pricing hash、verified_at／expires_at
- prompt adapter ID／version

Worker：

- replacement group
- prompt adapter
- effective eligible regions（只讀）
- eligible binding count
- runtime region coverage
- coverage gap warning
- `runtime_ready`／circuit summary
- tightening constraint ref與「subset proof passed」（只讀）

Country simulation：

- Admin可輸入 TW／HK／unknown／XX與 execution profile，分別顯示 user-country gate、provider account/egress gate、effective Worker、完整 Crew coverage與內部 reason codes。
- simulation不得建立可重用使用者 decision，也不得將 country寫入 public catalog cache。

Assistant路由（獨立導覽區，不塞入Model Route頁）：

- list/filter：capability、draft/published、kill、coverage、gap、expiry、probe狀態；
- capability matrix：六個keys × primary/replacements × TW/HK/unknown/EU；
- default + ordered replacement editor：只選既有logical models/bindings/policy refs；
- coverage badge：`verified_set | global_unspecified | restricted | evidence_derived_universal`，顯示evidence與expiry；禁止手勾universal；
- budget/timeout/assets/pages/seconds/bytes/tokens與structured-output schema；
- privacy/ZDR、雙gate refs、etag與kill switch；
- country simulator、coverage gap、cost/latency/quality/solidity preview；
- OpenRouter draft import tray→probe/eval/privacy/geo/rate evidence→human promote；
- draft diff、immutable revision bundle、rollback preview、audit history；ACR coupling未裁決前UI不得宣稱「full rollback」。
- Current Capability dashboard：`capability × input_mime × output_mime × region`，顯示`ready | partial | gap | out_of_scope`。
- evidence columns：schema-only／adapter／executor/runtime／closed contract／rate card／tests；generation另列preview/download、quality、lifecycle。
- filters/badges：TW/HK/unknown/EU、evidence expiry、replacement depth、publish blockers，以及`analysis | generation | local_tool | fixed_asset_mux`；fixed mux不得被聚合為audio generation。
- `evidence_derived_universal`、`global_unspecified`、`global_only_eligible`與`all_location_guaranteed`分四欄；最後一欄目前顯示空集合且只能derived。

權限：viewer可看projection；route-editor可改draft但不可promote；probe-runner可更新evidence但不可改route；publisher可CAS publish/rollback；emergency-operator可kill但不可放寬policy。所有mutation都需RBAC、actor、reason、etag與audit。

### 9.2 API

- `GET/PATCH /v1/admin/policies/{id}`
- `GET /v1/admin/model-routes/{id}/effective-policy?country=TW`
- `POST /v1/admin/routing/simulate`（Admin-only、audited、no-store）
- `GET/POST/PATCH /v1/admin/assistant-capability-routes`（draft + etag）
- `POST /v1/admin/assistant-capability-routes/{capability}/simulate`
- `POST /v1/admin/assistant-capability-routes/discovery/sync`
- `POST /v1/admin/assistant-capability-routes/{capability}/probe`
- `POST /v1/admin/assistant-capability-routes/publish`（CAS；推薦與Catalog atomic）
- `POST /v1/admin/assistant-capability-routes/{capability}/kill`
- `GET/PATCH /v1/admin/assistant-auto-router-policy`（draft + etag；只允許§5.8 scope）
- `POST /v1/admin/assistant-auto-router-policy/simulate`（metadata/fixture only，禁止付費call）
- `GET /v1/admin/capabilities/coverage`（readiness + MIME IO + region + evidence；Admin-only）
- `POST /v1/admin/capabilities/discovery`（只建draft）
- `POST /v1/admin/capabilities/{draft_id}/promote`（執行Gap-Fill gate，不可跳步）
- 現有 `PATCH /v1/admin/model-routes/{id}`、Worker、bindings additive 擴充。
- `POST /v1/admin/catalog/validate` 回 region matrix／coverage issues，不 publish。
- `POST /v1/admin/catalog/publish` 維持唯一 publish seam。
- `POST /v1/admin/catalog/revisions/{revision}/rollback`，body含`etag`與`reason`；實作`rollbackToRevision(revision, etag)`，成功回**新的**published version。

### 9.3 Validation／publish gate

阻擋 publish：

- policy ref 不存在／inactive／expired；
- country code、macro region vocabulary 無效；
- allow／deny衝突未按 deny precedence；
- restricted binding `unknown` 未明示；
- source／version／retrieved_at 缺失；
- AI Worker 無 replacement contract或 prompt adapter；
- replacement group IO／modality／privacy 不相容；
- Worker constraint無法證明為 route/binding policy subset；
- provider account／egress policy缺 source/version/expiry/runtime evidence；
- Worker/ACR嘗試手填`availability_class`或`global_only_eligible`；這兩者不得是authorable gate欄位；
- unknown coverage引用`global_unspecified`／`evidence_derived_universal`代替`isGlobalOnlyEligible(...)`，或policy未明示`unknown=allow + scope=global_only`；
- 任一role slot在unknown矩陣沒有至少一條predicate PASS的binding chain；
- official Crew 既宣稱可用卻 region matrix 無 materialization；
- official Crew宣稱geo substitution／auto replacement，但缺該Crew的Quote→Queue→executor snapshot-consumption evidence；
- rate basis 不涵蓋可自動選用的最貴 preflight replacement；
- OpenRouter fallback 未限制 `only/order/allow_fallbacks/require_parameters/data_collection/zdr`；
- production binding使用rolling `~latest` alias、free endpoint或未鎖exact endpoint ordering；
- model-level宣稱能力未被endpoint contract probe證明，或capability/pricing hash drift；
- EU coverage由provider名稱推論，未通過OpenRouter EU models API；
- Qwen video/JSON/region、media limits或schema adherence仍未probe；
- ACR capability缺primary、完整replacement evidence、limits、schema、雙gate/privacy refs、etag或kill狀態；
- ACR手動宣稱universal、coverage evidence過期，或unknown chain含未通過`isGlobalOnlyEligible(...)`的binding；
- `url_to_text`在SSRF/privacy/contract probes未PASS前設為enabled；
- ACR引用未發布route/binding，或ACR/Catalog version coupling造成dangling ref；
- draft/schema/roster/modality或`executable:true`在缺adapter/executor、closed ArtifactContract、rate card或tests時投影`ready`；
- generation缺preview/download或quality/lifecycle evidence卻投影`ready`；
- `all_location_guaranteed`由手填、`global_only_eligible`或coverage projection推導，或缺immutable `product_service_country_set_ref`／逐binding evidence／expiry；
- Auto Router使用deprecated`openrouter/auto`、wildcard/unfrozen `allowed_models`、未鎖provider/privacy/price/schema/budget，或無法snapshot實際chosen model/binding/contract；
- Auto Router allowed pool含未published/非READY route，或chosen provider無法映射既有binding；
- Auto Router被放入Paid Crew runtime/Quote recovery、附件analyzer、producer或runtime Worker creation；
- WorkerPicker hard filter、PromptAdapter golden、StepManifest closure或solidity hard-pass未通過；
- consumer projection洩漏 model／provider／policy raw data。
- public catalog包含 country-specific availability，或 authenticated availability缺 user-bound/no-store cache policy。

警告但可 publish：單一 provider failure domain、某 region只有 senior 高價 replacement、unknown coverage為零；須 Admin 明確 acknowledge並寫 audit。

---

## 10. API、schema、migration、seed、cache、observability、安全

### 10.1 API／schema

- `plan/openapi.yaml`：
  - Chat create／message保留 `asset_ids`，補 attachment analysis status／typed `IntentBrief` version。
  - Assistant turn內部snapshot凍結ACR/capability/etag、primary/replacements、limits、schema與policy/binding/probe versions；consumer DTO只回Role-forward degraded/gap。
  - 不新增永久 Profile `service_country`；敏感 request由server產生短效 signed decision。
  - `POST /v1/crews/{id}/availability` 與 materialization皆authenticated、no-store、Role-forward；Official/My Crew內部統一呼叫 `resolveExecutablePlan`。
  - Quote consumer DTO仍不含 model/provider；server snapshot新增 immutable `policy_decision_id`、country signal provenance、user-country/provider-execution gate versions、policy/binding/replacement family/prompt adapter versions、每step candidate ordering、ceiling、expiry。
  - Quote status新增 `invalidated`／`needs_requote`；Reserve前在同一 transaction/CAS revalidate decision expiry與所有 revision。
  - 新增 stable errors。
- `IntentBrief` 升到 v2，dual-read v1。
- Catalog schema additive；policy registry、binding refs、replacement contracts、prompt adapters。
- Analyzer route schema新增model vs endpoint capability、routing family、Intern/free限制、probe evidence與web adapter contracts。
- ACR schema獨立於`model_routes`，只允許refs；Crew schema新增engine/picker/solidity versions、StepManifest與server-only selection evidence。
- capability implementation evidence是獨立於model modality與geo coverage的derived projection：

```ts
type CapabilityReadiness = 'ready' | 'partial' | 'gap' | 'out_of_scope';
type CapabilityKind = 'analysis' | 'generation' | 'local_tool' | 'fixed_asset_mux';

type CapabilityImplementationEvidence = {
  capability_key: string;
  kind: CapabilityKind;
  input_mime_patterns: string[];
  output_mime_patterns: string[];
  published: boolean;
  active: boolean;
  runtime_ready: boolean;
  adapter_ref: string | null;
  executor_ref: string | null;
  provider_submit_evidence:
    | { status: 'verified'; probe_ref: string }
    | { status: 'not_applicable'; executor_test_ref: string }
    | null;
  artifact_contract_ref: string | null;
  artifact_contract_closed: boolean;
  rate_card_ref: string | null;
  contract_test_evidence_ref: string | null;
  preview_evidence_ref?: string | null;
  download_evidence_ref?: string | null;
  quality_evidence_ref?: string | null;
  lifecycle_evidence_ref?: string | null;
  evidence_expires_at: string;
  readiness: CapabilityReadiness; // server-derived only
  readiness_reason_codes: string[];
};
```

- generation的`ready`要求四個optional generation evidence refs都非null且有效；`fixed_asset_mux`不可滿足`generation`。
- external AI route的`ready`要求verified provider submit probe；local tool可標`not_applicable`，但必須有真實executor integration evidence，不能以null/stub通過。
- `all_location_guaranteed`是另一個server-derived set projection：對產品服務國家全集逐國、逐slot、逐binding驗證雙gate與完整executable chain；不能由`readiness`、`evidence_derived_universal`或`global_only_eligible`代入。截至稽核日其Worker/Crew set皆為空。

```ts
type AllLocationGuaranteeProjection = {
  product_service_country_set_ref: string; // immutable versioned country universe
  policy_revision: string;
  capability_evidence_revision: string;
  guaranteed_worker_refs: string[]; // derived; currently []
  guaranteed_crew_refs: string[];   // derived; currently []
  evaluated_at: string;
  evidence_expires_at: string;
};
```

- Assistant Auto Beta turn snapshot另存exact `allowed_models`、provider constraints、budget/schema refs與實際chosen model/binding/contract hash；缺任一欄不執行。

### 10.2 D1／短效 decision storage migrations

- 新表建議：
  - `policy_decisions`：opaque ID、owner binding、雙 gate provenance/version/result、snapshot hash、issued/expiry、signature key version；短 TTL清除，不保存原始 country。
  - `crew_materializations`：owner、template、resolved plan、catalog/policy version、snapshot hash、expiry。
  - `attachment_analyses`：asset、analyzer kind、policy hash、result R2 ref、status、expiry。
  - `assistant_turn_route_snapshots`：turn、capability、ACR etag/version、frozen refs/limits/schema、policy decision、expiry；Auto Beta另存exact allowed pool、provider/privacy/price contract與actual chosen model/binding/contract hash；不複製model route SSOT。
  - `provider_job_attempts`：task/stage、immutable stage snapshot hash、binding、`provider_job_id`、submit idempotency key、billable-attempt ordinal、state、ledger owner、timestamps；unique(task, stage, idempotency key)。
  - `published_revision_bundles`：immutable bundle revision、Catalog/ACR/policy/binding refs與content hashes、parent revision、created actor/reason/time；歷史只append，不可update/delete。
  - `publish_heads`：scope、current bundle revision、etag；publish與rollback以單一transaction CAS更新。
  - `routing_decisions` 不保存 prompt；只保存 task／quote關聯、reason codes、versions、chosen opaque internal IDs、cost class。
- `quotes.route_snapshot_json` 沿用，不需另複製 provider payload。
- migration forward-only；不 backfill或建立永久 country profile。先 shadow產生decision，再於 Quote／Queue submit強制。
- Queue message明示`operation=submit|poll|fetch|finalize`；只有`submit`要求當下decision有效，後三者必須引用已記錄provider job與stage snapshot。
- ACR若採同`catalog_version`，以單一draft/publish transaction產生；若owner選獨立版，必須有cross-version reference constraint與two-phase CAS（見§14.3）。
- 推薦baseline是每次publish保存同一immutable Catalog+ACR revision bundle；在§14.3.1 owner裁決前，不得在文件、Admin或runbook宣稱已具有full rollback。

### 10.3 Catalog seed／cache

- seed 加 policies／replacement contracts／prompt adapters，bump `catalog_version`。
- seed僅可使用pinned canonical model/version與已probe endpoint；rolling alias和free route只能放experiment/intern draft，不能進production primary。
- dev auto-seed行為維持；production 不覆寫已發布 Catalog。
- compiled effective policy cache key：

```text
catalog_version
policy_registry_version
country_signal_ephemeral_bucket
provider_execution_profile_version
privacy_class
modality_set
```

- cache只存 opaque eligible refs／binding IDs與 reason codes，短 TTL；policy publish必須 version bump自然失效。
- Quote materialization snapshot不可因 cache刷新而變更。
- public catalog cache key永遠不含 country且內容region-neutral；authenticated availability禁止shared cache。
- ACR compiled cache key包含catalog/ACR version、capability、country bucket、privacy class、modality與probe hashes；kill switch走低TTL/explicit purge，不可等待一般cache自然過期。
- Auto Beta cache/decision key另含Auto policy version、exact allowed-model hash、provider constraint hash、budget/schema version；任何chosen-model或pool drift都invalidate，不依賴session stickiness cache。

### 10.4 Observability

指標：

- `routing.eligibility.decision{country_bucket,reason,policy_version}`
- `routing.materialization.substitution{from_tier,to_tier,reason}`
- `routing.coverage_gap{region,capability}`
- `assistant.analyzer{mime,kind,outcome,latency,cost}`
- `provider.route{binding,processing_region,outcome}`
- `quote.requote_required{reason}`
- `policy.version_drift`
- `routing.gate{gate=user_country|provider_execution,result,reason,version}`
- `queue.policy_decision_rejected{reason=expired|revision|signature|audience}`
- `assistant.platform_cost{route,modality,outcome}`（與 user wallet ledger分離）
- `provider.endpoint_drift{binding,kind=capability|price|privacy|region|disappearance}`
- `assistant.budget{modality,outcome=within|degraded|rejected,policy_version}`
- `assistant.route{capability,acr_version,outcome,coverage_status,replacement_depth}`
- `capability.readiness{capability,kind,state,missing_gate}`
- `capability.gap_fill{capability,stage,outcome,blocker}`
- `auto_router.decision{mode=discovery|shadow|assistant_text,outcome,contract_version}`
- `auto_router.drift{kind=allowed_model|provider|privacy|price|chosen_snapshot}`
- `composition.picker{engine_version,picker_version,outcome,reason}`
- `composition.solidity{plan_type,hard_pass,warning_bucket,scorer_version}`
- `composition.gap{role,artifact_contract,reason}`
- `composition.qa{checkpoint,outcome,failure_policy}`
- `durable.submit{outcome=accepted|blocked_expired|deduplicated|uncertain}`
- `durable.job{operation=poll|fetch|finalize,outcome,state}`
- `durable.reconciliation_hold{reason,ledger_owner}`
- `web.fetch{adapter,outcome,ssrf_reason,latency,bytes}`（不得含URL query或內容）

SLO 推薦：

- policy resolve p95 < 25 ms（cache hit < 5 ms）
- text Assistant first response p95 < 8 s
- attachment analyzer fan-in p95 < 20 s（scanned PDF、audio/video另按頁/時長 cap）
- materialization p95 < 150 ms（不含 analyzer）
- 100% provider submits有 policy hash與processing-region evidence
- 100% provider submits同時有有效 signed decision、雙 gate證據與snapshot candidate ordering
- 100%投影為`ready`的capability同時有implementation evidence；generation另有preview/download/quality/lifecycle evidence
- 0個Auto Router call進入Paid Crew、附件analyzer或producer path
- 0 次 Capture超 Quote ceiling；0 次 consumer model ID洩漏

### 10.5 安全／隱私

- 所有 asset先 owner／ready／MIME sniff／size cap；不要信任 client MIME。
- PDF／DOCX extraction在 sandbox／限制解壓比、頁數、嵌套物件，防 zip bomb／parser exploit。
- audio/video限制codec、duration、dimensions/resolution、frames、channels與decompression/decoder資源；先metadata/keyframes後才外送。
- analyzer輸出視為 untrusted user data，套 `<USER_DATA>` delimiter；禁止附件內容覆寫 policy／system instruction。
- OpenRouter明確送 `data_collection:"deny"`、需要時 `zdr:true`；若無 endpoint符合就 fail，不放寬。
- logs不記 prompt／附件內容、IP、model output原文；secrets維持 server-side。
- logs／D1不永久記原始 country；只留短 TTL decision與不可逆 aggregate telemetry。
- policy update與Admin publish要 audit actor、diff、source、acknowledgement。
- URL fetch遵循§5.6 OWASP controls；每個DNS/redirect hop重驗A/AAAA與destination，web content標UNTRUSTED，robots/paywall不得繞過。
- OpenRouter inference `zdr`不涵蓋web tool/plugin；web adapter retention/training policy需獨立binding與decision。

### 10.6 Error taxonomy

| Code | 層 | retryable | consumer 文案方向 |
|---|---|---:|---|
| `LOCATION_SIGNAL_UNKNOWN` | request | 是 | 無法確認目前服務地區 |
| `LOCATION_SIGNAL_UNTRUSTED` | request | 是 | 無法確認目前服務地區 |
| `UNKNOWN_GLOBAL_ONLY_EVIDENCE_MISSING` | resolver | 否 | 目前無法確認此服務可供未知地區使用 |
| `NO_GLOBAL_ONLY_COMPLETE_CHAIN` | resolver/composition | 否 | 目前無法在未知地區完整安排此服務 |
| `PROVIDER_EXECUTION_POLICY_DENIED` | binding | 否 | 此執行路徑目前不可用 |
| `POLICY_DECISION_EXPIRED` | quote/queue | 是 | Crew 可用性已過期，請重新取得 Quote |
| `POLICY_UNAVAILABLE` | catalog | 是 | 目前無法確認員工可用性 |
| `POLICY_VERSION_DRIFT` | quote/task | 是 | Crew 資訊已更新，請重新取得 Quote |
| `NO_ELIGIBLE_WORKER` | planner | 否 | 目前沒有符合需求的可用員工 |
| `NO_ELIGIBLE_BINDING` | provider | 是/否 | 此員工目前不可用 |
| `ATTACHMENT_ANALYSIS_UNAVAILABLE` | analyzer | 是 | 附件暫時無法分析 |
| `ATTACHMENT_UNSUPPORTED` | analyzer | 否 | 不支援此附件格式 |
| `CAPABILITY_NOT_IMPLEMENTED` | catalog/composition | 否 | 此能力尚未完成可執行整合 |
| `OUTPUT_MODALITY_UNSUPPORTED` | contract | 否 | 目前不支援所需輸出格式 |
| `ARTIFACT_CONTRACT_MISSING` | catalog/composition | 否 | 此能力缺少完整輸出契約 |
| `GENERATION_PREVIEW_UNAVAILABLE` | generation | 否 | 此生成結果目前無法安全預覽或下載 |
| `RATE_CARD_UNVERIFIED` | catalog/quote | 否 | 此能力尚未完成價格驗證 |
| `AUTO_ROUTER_CONTRACT_UNPROVEN` | assistant routing | 否 | 自動路由尚未通過執行契約驗證 |
| `MATERIALIZATION_FAILED` | crew | 否 | 此 Crew目前無法完整安排 |
| `REPLACEMENT_CONTRACT_MISMATCH` | routing | 否 | 無相容替代員工 |
| `REQUOTE_REQUIRED` | billing | 否 | 替代方案價格不同，請確認新 Quote |
| `QUOTE_CEILING_EXCEEDED` | billing | 否 | 執行不能超過已確認上限 |
| `PROVIDER_REGION_REJECTED` | runtime | 視 policy | 服務地區限制；不得 US relay重試 |
| `ENDPOINT_CAPABILITY_DRIFT` | catalog/runtime | 是 | 服務能力已更新，請重新取得方案 |
| `ASSISTANT_BUDGET_EXCEEDED` | assistant | 否 | 請縮小附件或減少內容 |
| `WEB_FETCH_BLOCKED` | web adapter | 否 | 此網址無法安全讀取 |
| `WEB_CONTENT_UNTRUSTED` | normalizer | 否 | 網頁內容無法安全採用 |
| `ASSISTANT_ROUTE_DISABLED` | ACR | 否 | 此項Assistant能力目前停用 |
| `ASSISTANT_ROUTE_GAP` | ACR | 否 | 此附件目前無完整可用分析鏈 |
| `ACR_VERSION_DRIFT` | turn/publish | 是 | Assistant路由已更新，請重試 |
| `NO_COMPLETE_CHAIN` | composition | 否 | 目前無法完整安排此Crew |
| `WORKER_SELECTION_GAP` | picker | 否 | 目前沒有符合條件的員工 |
| `PROMPT_ADAPTER_MISMATCH` | prompt compiler | 否 | 此替代員工暫不相容 |
| `PLAN_SOLIDITY_FAILED` | composition | 否 | Crew配置未通過執行檢查 |
| `STEP_QA_FAILED` | execution | 視failure policy | 此步驟未通過品質檢查 |
| `DURABLE_SUBMIT_DECISION_EXPIRED` | workflow submit | 否 | 執行授權已過期，需重新取得Quote |
| `DUPLICATE_PROVIDER_SUBMIT_BLOCKED` | workflow submit | 否 | 已存在相同執行請求 |
| `PROVIDER_JOB_RECONCILIATION_HOLD` | workflow/ledger | 是 | 既有工作正在核對，不會重複計費 |

---

## 11. Deterministic routing pseudocode 與主流程

### 11.1 Resolver pseudocode

```ts
function resolveEligibleWorkers(input: RoutingInput): RoutingDecision {
  assertPublishedCatalog(input.catalog);
  const countrySignal = ephemeralCountrySignal(normalizeCfCountry(input.requestCfCountry));

  const candidates = input.catalog.workers
    .filter(isActivePublishedRuntimeReady)
    .filter(worker => hasReadyImplementationEvidence(worker, input.contract))
    .filter(worker => contractCoversIntent(worker, input.intent));

  const eligible = [];
  const rejected = [];

  for (const worker of candidates) {
    const route = routeFor(worker);
    const bindings = [];

    for (const binding of route.bindings) {
      const policy = compileEffectivePolicy({
        bindingPolicy: policyByRef(binding.serviceEligibilityPolicyRef),
        providerExecutionPolicy: policyByRef(binding.providerExecutionPolicyRef),
        routeUpperBound: policyByRef(route.upperBoundPolicyRef),
        workerTighteningConstraint: policyByRef(worker.constraintPolicyRef),
      });

      const userCountryGate = evaluateUserCountryGate(policy, countrySignal);
      const providerExecutionGate = evaluateProviderExecutionGate(policy, {
        accountClass: binding.providerAccountClass,
        endpoint: binding.endpoint,
        egressProfile: input.attestedEgressProfile,
        runtimeEvidence: input.runtimeEvidence,
      });
      if (!userCountryGate.allowed || !providerExecutionGate.allowed) {
        rejected.push(reason(worker, binding, userCountryGate, providerExecutionGate));
        continue;
      }
      const privacyOk = meetsPrivacy(binding, input.privacyContract);
      const costOk = withinPreQuoteBudget(worker, binding, input.budget);
      const healthOk = !circuitOpen(binding, actualExecutionRegion());
      if (countrySignal.kind !== 'trusted' && !isGlobalOnlyEligible(
        binding,
        withRuntimeChecks(policy, {
          privacy_ok: privacyOk,
          cost_ok: costOk,
          health_ok: healthOk,
        }),
        providerExecutionGate.evidence,
      )) continue;
      if (!privacyOk) continue;
      if (!endpointProbeFresh(binding) || hasCapabilityOrPricingDrift(binding)) continue;
      if (!effectiveEndpointCapability(binding).covers(input.contract)) continue;
      if (!processingRegionAllowed(binding, input.processingRegionRequirement)) continue;
      if (!healthOk || !costOk) continue;
      bindings.push(binding);
    }

    if (bindings.length > 0) {
      eligible.push(projectWorkerWithEligibleBindings(worker, rank(bindings)));
    }
  }

  const completeCrewsOnly = requireEveryRoleSlotHasEligibleBindingChain(eligible);
  if (countrySignal.kind !== 'trusted' && !completeCrewsOnly.hasCompleteRequestedChain) {
    return deniedSignedDecision('NO_GLOBAL_ONLY_COMPLETE_CHAIN');
  }
  return signedShortLivedDecision({
    eligibleWorkers: rankReplacementFamilies(completeCrewsOnly.workers),
    rejectedReasonCodes: rejected,
    catalogVersion: input.catalog.catalog_version,
    policyVersion: input.catalog.policy_registry_version,
    countrySignalProvenance: countrySignal.provenance,
    providerExecutionProfileVersion: input.attestedEgressProfile.version,
    expiresAt: shortTtl(),
  });
}
```

Durable Queue／Workflow operation不得共用「每次都驗TTL後submit」路徑：

```ts
async function executeDurableOperation(message) {
  const stage = loadImmutableTaskStageSnapshot(message.stage_snapshot_ref);

  if (message.operation === 'submit') {
    assertDecisionValidNow(stage.policy_decision_id);
    assertNoSafetyRevocation(stage);
    const attempt = await casClaimUniqueSubmit(stage, message.idempotency_key);
    if (attempt.provider_job_id) return enqueuePoll(attempt.provider_job_id);
    const result = await submitProvider(stage.binding, message.idempotency_key);
    await durablyRecordProviderJobBeforeSleep(attempt, result.provider_job_id);
    return enqueuePoll(result.provider_job_id);
  }

  const attempt = requireRecordedProviderJob(message.provider_job_id, stage);
  if (hasSafetyRevocation(stage)) {
    return moveToReconciliationHold(attempt, ADR_0013_SINGLE_LEDGER_OWNER);
  }
  return pollFetchOrFinalizeRecordedJob(attempt); // never re-submit
}
```

ACR與composition核心：

```ts
function resolveAssistantTurn(acr, assets, decision): AssistantTurnSnapshot | RoleForwardGap {
  assertEtagAndPublished(acr);
  const perAsset = assets.map(asset => {
    const route = acr.byCapability[capabilityFor(asset)];
    assert(route.kill_switch.killed === false);
    return preflightOrderedCandidates(route, decision)
      .filter(bindingEffectivePolicyPasses)
      .filter(binding => decision.isUnknown
        ? isGlobalOnlyEligible(
            binding,
            binding.effectivePolicy,
            binding.executionEvidence,
          )
        : true);
  });
  if (!allRequiredAssetsHaveCompleteChain(perAsset)) return textOnlyDegradedOrGrill();
  return casFreezeTurnSnapshot(acr, perAsset);
}

async function resolveAssistantAutoTextFallback(policy, input, decision) {
  assert(policy.router === 'openrouter/auto-beta');
  assert(input.funding === 'platform' && input.kind === 'text_only');
  assert(input.assets.length === 0 && input.quote_id == null);
  assertExactPinnedAllowedModels(policy.auto_router_plugin.allowed_models);
  assertProviderPrivacyPriceSchemaBudgetFrozen(policy);
  const candidates = policy.auto_router_plugin.allowed_models
    .map(loadPublishedReadyRoute)
    .filter(route => bindingEffectivePolicyPasses(route, decision));
  const response = await callAutoBeta({
    ...policy,
    auto_router_plugin: {
      ...policy.auto_router_plugin,
      allowed_models: candidates.map(exactId),
    },
  });
  const selected = mapResponseToPublishedBinding(response);
  if (!selected || !contractHashMatches(selected, policy)) {
    throw new Error('AUTO_ROUTER_CONTRACT_UNPROVEN');
  }
  return freezeAssistantDecisionSnapshot(response, selected, policy);
}

function compose(input): MaterializedExecutionPlan | RoleForwardGap {
  const readiness = projectCapabilityReadiness(input.catalog, input.intent.artifactContracts);
  if (!readiness.hasCompleteReadyChain) {
    return roleForwardGap(['CAPABILITY_NOT_IMPLEMENTED', ...readiness.reasonCodes]);
  }
  const eligible = EligibilityProjector.project(input);
  const topology = TopologyCompiler.compileDeterministically(input.intent, input.artifactContracts);
  const picked = WorkerPicker.pick(topology, eligible, FIXED_LEXICOGRAPHIC_PROFILE);
  if (!picked.complete) return roleForwardGap(picked.reasonCodes);
  const prompts = PromptCompiler.compileWithAdapters(picked, input.promptContracts);
  const steps = StepManifestBuilder.build(topology, picked, prompts);
  const solidity = SolidityScorer.score(steps, picked.selectionEvidence);
  if (!solidity.hard_pass) return roleForwardGap(solidity.reason_codes);
  return PlanMaterializer.freeze(steps, solidity, picked.selectionEvidence);
}
```

```mermaid
flowchart TD
  A[Request + ephemeral CF country] --> L[Country signal provenance]
  X[Provider account + endpoint + attested egress] --> G[Provider execution gate]
  C[Published Catalog + policy registry] --> R[Deterministic policy resolver]
  L --> R
  G --> R
  H[Runtime health/circuit] --> R
  CE[Capability implementation evidence] --> R
  I[Normalized IntentBrief + contracts + budget] --> R
  R -->|eligible projection| TC[TopologyCompiler deterministic DAG]
  TC --> WP[WorkerPicker hard filter + fixed lex rank]
  WP --> PC[DeepSeek PromptCompiler only]
  PC --> SM[StepManifestBuilder + QA]
  SM --> SS[SolidityScorer hard gate]
  SS --> M[PlanMaterializer via resolveExecutablePlan]
  M --> Q[Immutable Quote snapshot + ordered candidates]
  Q --> W[Reserve-time revalidate/CAS]
  W -->|valid| T[Reserve → Task + Queue signed decision]
  W -->|drift/expired| N[invalidated / needs_requote]
  T --> E[First submit: verify decision + CAS idempotency]
  T --> J[Recorded job: poll/fetch/finalize immutable snapshot]
  J --> HLD[Safety withdrawal → reconciliation hold/ledger owner]
  E --> F{Failure?}
  F -->|same-model allowed binding| B[Bounded fallback ≤ ceiling]
  F -->|cross-logical-model/worker or higher cost| U[needs_requote → ask user]
```

### 11.2 Sequence A：First message

```mermaid
sequenceDiagram
  participant U as User
  participant API
  participant ACR
  participant AR as Auto Beta text fallback
  participant A as Attachment Analyzer
  participant R as Policy Resolver
  participant E as CrewCompositionEngine
  U->>API: message + asset_ids
  API->>API: owner/MIME/size + ephemeral cf country
  API->>API: AssistantRoutePolicy budget/rate limit
  API->>ACR: resolve per-asset capability + CAS turn snapshot
  ACR->>R: primary/replacements + dual-gate refs
  R-->>ACR: eligible binding projection
  opt text-only + pinned fallback unavailable
    ACR->>AR: exact pool + provider/privacy/price/schema/budget
    AR-->>ACR: chosen model/binding/contract snapshot or fail closed
  end
  ACR->>A: per-asset frozen routes
  A-->>API: observations + provenance
  alt attachment chain incomplete
    API-->>U: text-only degraded/Grill; no false understanding
  else complete observations
  API->>API: normalize IntentBrief
  API->>E: resolveExecutablePlan(Assistant draft)
  E->>E: topology → picker → prompt → manifest → solidity
  E-->>API: immutable plan or Role-forward gap
  API-->>U: Role-forward response; no model/provider IDs
  end
```

### 11.3 Sequence B：Crew selection／materialization

```mermaid
sequenceDiagram
  participant U as User
  participant API
  participant C as Catalog
  participant R as Policy Resolver
  participant M as CrewCompositionEngine
  U->>API: select Official/My/Marketplace Crew
  API->>C: load published template/version
  API->>R: effective eligible workers/bindings
  R-->>M: EligibilityProjector input
  M->>M: TopologyCompiler → WorkerPicker
  M->>M: PromptCompiler → StepManifest → Solidity
  M-->>API: immutable plan + server-only selection evidence, or gap
  API-->>U: Role-forward composition + estimated range
```

### 11.4 Sequence C：Quote

```mermaid
sequenceDiagram
  participant U as User
  participant API
  participant M as Materialization
  participant Q as Pricing
  participant DB as D1
  U->>API: create Quote(materialization_id)
  API->>M: verify owner, expiry, policy/catalog versions
  M-->>API: fixed manifests + solidity + ordered bindings + adapters + evidence
  API->>Q: compute all step ceilings
  Q-->>API: estimate + max_reserved
  API->>DB: hash/store immutable server-only execution snapshot
  API-->>U: Credits + ceiling + expiry only
  U->>API: Reserve
  API->>DB: transaction/CAS revalidate decision + revisions
  alt valid
    API->>DB: Reserve and enqueue snapshot reference
  else expired or drifted
    API->>DB: invalidated / needs_requote
    API-->>U: 請重新取得 Quote
  end
```

### 11.5 Sequence D：首次 submit vs durable job continuation

```mermaid
sequenceDiagram
  participant QQ as Queue
  participant T as Task
  participant R as Runtime Router
  participant DB as Job Store
  participant P as Provider
  participant L as ADR-0013 Ledger Owner
  participant U as User
  participant Q as Quote
  QQ->>T: operation + stage snapshot ref
  alt operation = submit
    T->>R: frozen step + signed decision + idempotency key
    R->>R: verify signature/expiry/revision/both gates
    alt decision invalid or safety withdrawn
      R-->>U: needs_requote; zero provider call
    else valid first submit
      R->>DB: CAS claim unique submit attempt
      R->>P: submit frozen binding + idempotency key
      P-->>R: provider_job_id or pre-accept failure
      alt provider_job_id returned
        R->>DB: durably record job id before sleep
      else failure before acceptance
        R->>R: same-logical frozen binding only if decision still valid
      end
    end
  else operation = poll/fetch/finalize
    T->>DB: load task/stage-bound job snapshot
    DB-->>T: provider_job_id + idempotency + ledger owner
    alt no recorded job
      T-->>U: reconciliation/needs_requote; never resubmit blindly
    else recorded job
      T->>P: poll/fetch existing provider_job_id
      alt policy safety withdrawal
        T->>L: reconciliation_hold; stop new submits
        L->>L: single-owner capture/release/finalize
      else completed
        T->>T: post-step QA + checkpoint
        T->>L: idempotent capture/release
      end
    end
  end
```

---

## 12. 分階段 vertical slices

每一 task 限 S／M；不得先做完整水平層再整合。所有階段都要先由人類核准 Proposed ADR。

### Phase 0：決策與契約

#### Task 0.1（S）— Proposed ADR 與四維位置模型

- Dependencies：無。
- Likely files：新增 `docs/adr/0015-geo-aware-assistant-worker-routing.md`（**建議編號，不代表已接受**）；amend ADR清單見 §15。
- Acceptance criteria：
  - 四維位置與 no-US-relay 原則清楚。
  - 記錄本計畫§14.2A的已確認產品裁決，不把它們重新列為open questions。
  - user-country與provider account/egress雙 gate、短效 decision與Quote後 recovery界線清楚。
- Verification：
  - 人類 ADR review；連結官方來源可開啟。

#### Task 0.2（M）— Catalog／OpenAPI contract first

- Dependencies：0.1。
- Likely files：`plan/worker-catalog.schema.md`、`plan/openapi.yaml`、`worker/src/catalog/document-types.ts`、`apps/admin/src/lib/api.ts`。
- Acceptance criteria：
  - policy registry／雙 gate refs、StageIntent／ArtifactContract、replacement／adapter／materialized plan schema完整。
  - Quote immutable fields、Reserve revalidation、Queue `submit|poll|fetch|finalize`、provider job/idempotency與immutable revision bundle contract完整。
  - consumer DTO無 model/provider leakage。
- Verification：
  - `npx tsc --noEmit`
  - OpenAPI schema validator（若 repo 尚無，task內加入 focused validation script）。

#### Task 0.3（M）— Model/endpoint capability registry 與 probe contract

- Dependencies：0.2。
- Likely files：`plan/worker-catalog.schema.md`、Catalog document types/validator、provider endpoint discovery/probe fixtures、Admin API types。
- Acceptance criteria：
  - model-level與endpoint-level capability分欄；effective capability採交集。
  - binding凍結canonical model/version、endpoint slug、context/tools/schema/media、region/privacy/pricing evidence與expiry。
  - production禁止rolling alias/free primary；EU coverage只由EU models API證明。
  - capability readiness schema分開schema/adapter/executor/runtime/closed contract/rate/tests與generation交付證據；`readiness`、`all_location_guaranteed`皆server-derived。
- Verification：
  - mocked OpenRouter models/endpoints/EU response contract tests。
  - endpoint capability/pricing drift invalidation tests。

#### Task 0.4（M）— ACR／Composition contracts 與 Proposed ADR文字

- Dependencies：0.2、0.3。
- Likely files：`plan/worker-catalog.schema.md`、`plan/openapi.yaml`、Proposed ADR-0015 draft、catalog/admin document types。
- Acceptance criteria：
  - `assistant_capability_routes`獨立於`model_routes`且只存refs；六capabilities、coverage evidence、limits、schema、kill、etag完整。
  - `MaterializedExecutionPlan`、StepManifest、selection evidence、PromptContract與CrewSolidityScore schemas versioned。
  - ACR/Catalog coupling保留owner decision，schema預設支援推薦的same-bundle atomic publish與new-version rollback，但不得標示full rollback已決定。
- Verification：
  - schema fixtures與consumer redaction contract tests。

#### Task 0.5（S）— Current capability baseline fixtures

- Dependencies：0.3。
- Likely files：Catalog audit fixtures／readiness projector tests／Admin coverage DTO fixtures；不修改runtime能力。
- Acceptance criteria：
  - §1.5每一列都有repo evidence refs與stable READY/PARTIAL/GAP snapshot。
  - `all_location_guaranteed` Worker/Crew arrays固定驗證為空；不由global/coverage欄代入。
  - schema/roster/stub/`executable:true` fixture都不能單獨通過READY。
- Verification：
  - `npx vitest run worker/src/catalog`
  - capability baseline snapshot review。

### Phase 1：Deterministic resolver 最小縱切

#### Task 1.1（M）— 雙 gate policy compiler + TW/HK/unknown

- Dependencies：0.3。
- Likely files：`worker/src/catalog/geo-policy.ts`、`worker/src/catalog/geo-policy.test.ts`、`worker/src/catalog/validate.ts`。
- Acceptance criteria：
  - user-country與provider account/egress gate各自有source/version/expiry/evidence並採AND。
  - 唯一`isGlobalOnlyEligible(binding, effectivePolicy, executionEvidence)`逐binding檢查`unknown=allow + scope=global_only`、雙gate execution evidence、privacy/cost/health與evidence expiry；Worker無可寫availability class。
  - TW／HK／unknown/XX/untrusted matrix測試全過；unknown只產生derived `global_only_eligible` bindings，且每slot至少一條完整chain。
  - route upper bound與Worker tightening constraint通過subset proof。
- Verification：
  - `npx vitest run worker/src/catalog/geo-policy.test.ts`

#### Task 1.2（M）— 短效 signed policy decision

- Dependencies：1.1。
- Likely files：短效 decision migration/store、`worker/src/http/location-context.ts`、signer/verifier、tests。
- Acceptance criteria：
  - server-side讀 `request.cf.country`；不讀 client header作 production truth。
  - 不建立永久country profile；decision具provenance、audience、雙 gate版本、TTL、signature/key version。
  - expiry／revision／signature失敗皆fail closed。
  - contract明示expiry阻擋首次submit；已記錄provider job的poll/fetch/finalize不取得第二次submit權。
- Verification：
  - `npm run db:migrate:local`
  - focused auth/bootstrap location tests。

#### Checkpoint 1

- resolver是純 deterministic；LLM零 policy輸入權。
- privacy review確認 retention。

### Phase 2：Assistant analyzer 縱切

#### Task 2.0（S）— AssistantRoutePolicy 與平台成本邊界

- Dependencies：1.2。
- Likely files：`worker/src/chats/*`、assistant route policy／rate limiter／cost telemetry與tests。
- Acceptance criteria：
  - versioned baseline含text US$0.01、image/file US$0.03、audio/video US$0.10、session US$0.50、fan-out≤4，以及8s/20s SLO；狀態為`recommended_pending_owner_acceptance`。
  - per-turn attachment caps、rate limit與deterministic escalation/degradation gate存在。
  - 超限縮頁/frames/resolution或要求縮小附件；不切free、不忽略附件、不降privacy。
  - analyzer／Planner成本只進platform telemetry；所有路徑都不呼叫user wallet Reserve/Capture/Release。
- Verification：
  - Assistant funding boundary tests；budget/rate-limit tests。

#### Task 2.1（M）— Text + deterministic DOCX／PDF extraction

- Dependencies：2.0。
- Likely files：`worker/src/assistant-analysis/*`、`worker/src/assets/ownership.ts`、assets tests、migration。
- Acceptance criteria：
  - PDF／DOCX owner gate可用；deterministic extraction first，extracted text交pinned DeepSeek 0731。
  - scanned/layout才走Gemini；Luna可replacement，Luna Pro只quality upgrade。
  - malicious／oversize／unsupported文件 fail closed。
- Verification：
  - `npx vitest run worker/src/assets worker/src/assistant-analysis`

#### Task 2.2（M）— Multimodal routing families + probes

- Dependencies：2.1。
- Likely files：assistant analyzer router、provider adapters、fixture tests。
- Acceptance criteria：
  - Gemini Flash-Lite具多輸入`omni_modal_capability`但不是coverage/all-location保證，也不可成為singleton；Google failure domain不可覆蓋所有replacement。
  - image replacement Luna/MiniMax、video replacement MiniMax、audio replacement Voxtral契約完整。
  - Qwen只在Alibaba endpoint的video/JSON/region probe通過後conditional啟用。
  - Nemotron/Ling/Laguna free只Intern/eval；rerank/embedding/video-generation models不能產生IntentBrief。
  - video先ffprobe/duration/codec/keyframes；scanned PDF只送必要vision頁。
- Verification：
  - model×endpoint modality/schema/media contract probes；mock provider，不呼叫付費 API。
  - TW/HK/unknown/EU fixture matrix。

#### Task 2.3（M）— IntentBrief v2 normalizer

- Dependencies：2.1、2.2。
- Likely files：`worker/src/planner/intent-brief.ts`、`session-brief.ts`、chat service／types／tests。
- Acceptance criteria：
  - observations有 provenance；conflict進 unknowns/Grill。
  - v1 dual-read，v2 writes。
- Verification：
  - `npx vitest run worker/src/planner/intent-brief.test.ts worker/src/chats`

#### Task 2.4（M）— Safe URL/WebObservation adapter

- Dependencies：2.1、2.3。
- Likely files：`worker/src/web-content/*`、chat URL intent normalizer、provider/service adapter types、OpenAPI與tests。
- Acceptance criteria：
  - replaceable adapter支援safe fetch/Firecrawl scrape、search、explicit crawl、schema-only extract；無Firecrawl MCP時不宣稱已整合。
  - 每次DNS與redirect重驗，阻擋loopback/RFC1918/link-local/metadata/IPv6 local/非標準port並限制bytes/time/redirect。
  - WebObservation保留URL/provenance/citation spans；content標UNTRUSTED且不能覆寫policy/tool args。
  - web tool retention/ZDR與inference policy分開。
- Verification：
  - SSRF DNS-rebinding/redirect/IPv6/metadata contract tests。
  - prompt-injection/citation provenance/robots/paywall tests。

#### Task 2.5（M）— ACR resolver + immutable turn snapshot

- Dependencies：0.4、1.2、2.0、2.2、2.4。
- Likely files：`worker/src/assistant-routing/*`、chat turn service、D1 migration/cache、OpenAPI與tests。
- Acceptance criteria：
  - 每asset依六capabilities fan-out；mixed保留provenance後fan-in。
  - primary/replacements由per-binding effective policy解析；unknown逐binding呼叫唯一predicate，只接受`global_only_eligible`完整chain。
  - turn snapshot凍結ACR etag/versions/limits/schema/candidates；provider call前CAS重驗kill/drift。
  - URL route預設disabled，SSRF/probe全PASS後才可publish enabled。
- Verification：
  - capability×TW/HK/unknown/EU matrix；kill/CAS/drift tests。
  - runtime同logical fallback與cross-model new-turn tests。

#### Task 2.6（M）— Auto Beta constrained Assistant text fallback

- Dependencies：0.3、2.0、2.5。
- Likely files：`worker/src/assistant-routing/*`、OpenRouter request/response contract adapter、turn snapshot、Admin discovery fixtures/tests。
- Acceptance criteria：
  - 只使用`openrouter/auto-beta`；`openrouter/auto`被validator拒絕。
  - discovery只建draft；shadow不增加付費provider call；production僅platform-funded text-only preflight fallback。
  - exact `allowed_models`、provider only/order/fallback/parameters/max_price/privacy、Assistant budget與schema全部凍結。
  - pre-submit contract snapshot + response-time CAS finalize實際chosen model/binding/contract hash；無法映射、finalize或drift即`AUTO_ROUTER_CONTRACT_UNPROVEN`且丟棄輸出。
  - Paid Crew runtime/Quote recovery、附件analyzer、image/video/audio/3D producer與runtime Worker creation均有hard deny。
- Verification：
  - Auto allowed-model/provider/privacy/price/schema/chosen-snapshot contract tests。
  - forbidden paid/attachment/producer/runtime-create call-path tests；mock only，不呼叫付費API。
  - `npx vitest run worker/src/assistant-routing`

### Phase 3：Eligible planning + composition

#### Task 3.1（M）— Planner allowlist 接 resolver

- Dependencies：1.2、2.3、0.3。
- Likely files：`worker/src/planner/worker-context.ts`、`worker/src/chats/routes.ts`、`worker/src/chats/service.ts`、tests。
- Acceptance criteria：
  - LLM只看到 eligible opaque workers。
  - OpenAI eligible／ineligible、primary down不會放寬 geo/privacy。
  - production Planner只接受`deepseek/deepseek-v4-flash-0731` snapshot；rolling alias只能experiment。
  - runtime fallback只准同logical Runware `deepseek:v4@flash`。
- Verification：
  - planner selection／contract tests。

#### Task 3.2（M）— Deterministic TopologyCompiler

- Dependencies：3.1。
- Likely files：`worker/src/planner/modality-compiler.ts`、new topology compiler／tests。
- Acceptance criteria：
  - desired artifacts反推role slots/IO DAG與最少充分topology。
  - text-only／illustrated document／image-to-video／mixed URL+PDF+image fixtures完整。
  - DeepSeek topology hint不可改hard graph；無法resolve即Grill/gap。
- Verification：
  - `npx vitest run worker/src/planner`
  - `npm run assistant:official-tools-eval`

#### Task 3.3（M）— EligibilityProjector + WorkerPicker

- Dependencies：3.2、1.2。
- Likely files：`worker/src/composition/eligibility-projector.ts`、`worker-picker.ts`、health/policy adapters與tests。
- Acceptance criteria：
  - 所有hard filters fail closed，Admin/LLM不可override。
  - schema-only、draft、stub、未驗rate或缺closed ArtifactContract不得進eligible；`partial`只允許其有完整READY evidence的精確子能力（例如I2V，不外推T2V）。
  - fixed lexicographic profile可重現；stable opaque tie-break與selection evidence完整。
  - publish/Quote race以catalog/policy/engine/picker versions CAS處理。
- Verification：
  - no-geo/mixed/tie/race/complete-chain picker tests。

#### Task 3.4（M）— PromptCompiler + StepManifestBuilder

- Dependencies：3.3。
- Likely files：`worker/src/planner/worker-instruction.ts`、`worker/src/composition/prompt-compiler.ts`、`step-manifest.ts`、verifier/tests。
- Acceptance criteria：
  - PromptContract含role/intent/constraints/provenance/IO/quality/safety/locale/injection/token budget。
  - replacement重新compile adapter；lint/schema/token/injection/redaction與golden fixtures通過。
  - StepManifest含pre/post QA、side effects、idempotency、ceilings與failure policy。
- Verification：
  - adapter mismatch、LLM invent worker、prompt injection、schema/token tests。

#### Task 3.5（M）— SolidityScorer + PlanMaterializer

- Dependencies：3.4。
- Likely files：`worker/src/composition/solidity.ts`、`plan-materializer.ts`、types/tests。
- Acceptance criteria：
  - handoff/contract/eligibility/ceiling為hard-pass；success probability只warn+shadow。
  - immutable plan含engine/picker/scorer versions與server-only selection evidence。
  - QA failure保留checkpoint並Role-forward re-quote；無silent paid recovery。
- Verification：
  - solidity hard/warn、QA fail、higher-cost replacement、no-complete-chain tests。

### Phase 4：Crew materialization + Quote

#### Task 4.1（M）— Replacement family resolver

- Dependencies：3.5。
- Likely files：`worker/src/catalog/replacements.ts`、health／Catalog validation／tests。
- Acceptance criteria：
  - same tier/cost/health/eligible與同modality contract優先；再 junior→mid→senior。
  - image/video/audio/file replacement family符合§5.4，不把embedding/reranker/generator放入analyzer family。
  - higher-cost/no replacement返回 stable result，不自動付費。
- Verification：
  - replacement matrix tests。

#### Task 4.2（M）— 統一 `resolveExecutablePlan`

- Dependencies：4.1。
- Likely files：crew service/routes/types、`worker/src/pricing/my-crew-quote.ts`、resolver、新 migration、OpenAPI、tests。
- Acceptance criteria：
  - `resolveExecutablePlan`是外部唯一seam，Official/My/Assistant draft/approved replan全委派`CrewCompositionEngine.compose()`。
  - Quote前完整檢查geo/health/runtime/IO/price/solidity；輸出immutable plan或Role-forward gap。
  - plan含policy decision、ordered candidates、policy/binding/family/adapter/engine/picker versions、selection evidence、ceiling與expiry。
- Verification：
  - materialization contract/integration tests。

#### Task 4.3（M）— Quote snapshot／version drift

- Dependencies：4.2。
- Likely files：`worker/src/quotes/service.ts`、`worker/src/pricing/my-crew-quote.ts`、task create tests。
- Acceptance criteria：
  - Quote hash含所有immutable decision/materialization fields。
  - Reserve transaction/CAS revalidate；expiry/revision drift原子標記`invalidated`/`needs_requote`且不Reserve。
  - candidate ordering不可因cache/health重新排序；Capture永不超 ceiling。
- Verification：
  - `npx vitest run worker/src/quotes worker/src/pricing worker/src/tasks`

#### Task 4.4（M，每個 Crew 一個 slice）— Official executor snapshot migration

- Dependencies：4.2、4.3。
- Likely files：`worker/src/tasks/service.ts`、各official pipeline adapter、crew lifecycle fixtures/tests。
- Acceptance criteria：
  - 每次只遷移一個 official Crew；crewId operation只執行snapshot step，不再自行選Worker/binding。
  - 未遷移Crew的availability明示不支援auto-substitution，rollout gate不可宣稱已支援。
  - 遷移完成者有Quote snapshot→Queue→executor consumption contract test。
- Verification：
  - focused per-Crew snapshot contract test。
  - `npx tsx scripts/official-crew-lifecycle-check.mts`

#### Task 4.5（S）— Region-neutral catalog 與 authenticated availability

- Dependencies：4.2。
- Likely files：catalog projection、crew availability route、OpenAPI、web consumer與cache tests。
- Acceptance criteria：
  - public catalog不含country-specific state且可shared cache。
  - authenticated availability/materialization為private/no-store且只回Role-forward完整Crew狀態。
  - unavailable Marketplace Crew仍可見、Quote disabled。
- Verification：
  - projection redaction與cache-header contract tests。

#### Checkpoint 2

- 跑 TW/HK/unknown × official/public/My Crew matrix。
- 人工確認 consumer response無 model/provider ID。

### Phase 5：Runtime fallback／recovery

#### Task 5.0（S，rollout blocker）— 移除 region-403 跨模型 fallback

- Dependencies：0.1；必須在任何 geo／materialization production rollout前完成。
- Likely files：`worker/src/execute/dispatch.ts`、failure classifier、ADR-0008 regression tests。
- Acceptance criteria：
  - feature off/shadow/enforce任一模式都不能恢復region 403跨logical-model retry。
  - 403只能嘗試snapshot內同logical-model binding；否則`needs_requote`且零額外provider call。
- Verification：
  - focused dispatch 403 regression tests。

#### Task 5.1（M）— Frozen binding fallback contract

- Dependencies：4.3、5.0。
- Likely files：ProviderRegistry／OpenRouter request builder／dispatch／failure classifier／tests。
- Acceptance criteria：
  - OpenRouter `only/order/allow_fallbacks/require_parameters/data_collection/zdr`與snapshot一致。
  - region reject不使用 US relay；不放寬 contract。
  - runtime只依immutable ordered candidate list前進，不重新排名。
- Verification：
  - provider contract tests；primary down tests。

#### Task 5.2（M）— Queue signed decision enforcement

- Dependencies：4.3、5.1。
- Likely files：`worker/src/queue/message.ts`、`worker/src/queue/consumer.ts`、task executor/provider submit與tests。
- Acceptance criteria：
  - Queue只攜帶／引用audience-bound短效signed decision與snapshot ref，不重新猜location。
  - 只有首次provider submit驗signature、expiry、revision、task/stage snapshot binding；失效零provider call並`needs_requote`。
  - Queue operation明分`submit|poll|fetch|finalize`；duplicate delivery與key rotation安全。
- Verification：
  - queue delay/expiry/revision/duplicate-delivery與sleep跨expiry contract tests。

#### Task 5.2A（M）— Durable provider job／ledger reconciliation

- Dependencies：5.2；只接既有ADR-0013 pilot，不擴Crew或stage範圍。
- Likely files：`worker/src/generation/`、Workflow/Queue adapters、provider job store、ledger owner、idempotency tests。
- Acceptance criteria：
  - 首次submit以CAS/idempotency claim保證單一billable attempt，成功後在Workflow sleep前durably記錄`provider_job_id`。
  - 已記錄job的poll/fetch/finalize使用task-bound/stage-bound immutable snapshot；TTL跨期不得觸發第二次submit。
  - 安全撤回阻擋新submit；既有job進`reconciliation_hold`，只由ADR-0013單一ledger owner執行Capture/Release/finalize。
  - submit結果不確定時以provider lookup/reconciliation處理，禁止blind retry與重複計費。
- Verification：
  - Queue/Workflow TTL expiry、sleep跨expiry、duplicate submit、provider response/write race、Reserve/Capture/Release invariant tests。
  - `npx vitest run worker/src/generation worker/src/queue worker/src/billing`

#### Task 5.3（M）— Re-quote recovery

- Dependencies：5.2A。
- Likely files：`worker/src/tasks/replan-remaining.ts`、failure envelope、routes、web recovery UI/API tests。
- Acceptance criteria：
  - cross-logical-model／Worker／higher cost一律需新Quote與approval。
  - checkpoints保留；無 silent paid retry。
- Verification：
  - recovery integration tests。

#### Task 5.4（S）— Local tool region declarations

- Dependencies：1.1。
- Likely files：Catalog seed/schema、SkillRunner runtime capability tests。
- Acceptance criteria：
  - `provider_execution=not_applicable`與實際runtime/storage residency分欄。
  - Queue/Cron restricted path未宣告region時 fail closed。
- Verification：
  - `npx vitest run worker/src/skills`

### Phase 6：Admin + lifecycle

#### Task 6.1（M）— Admin policy／effective preview UI

- Dependencies：4.1。
- Likely files：`apps/admin/src/pages/WorkerDetailPage.tsx`、model route/policy pages、`apps/admin/src/lib/api.ts`、admin routes。
- Acceptance criteria：
  - 編 SSOT refs；Worker effective policy只讀。
  - country/execution-profile simulation分別顯示雙 gate；coverage gap／replacement／source/version/expiry警告可見。
  - simulation audited、no-store且不改public catalog。
- Verification：
  - Admin component tests；`npm run build --prefix apps/admin`。

#### Task 6.2（M）— Publish-gate infrastructure

- Dependencies：6.1、4.3。
- Likely files：Catalog/ACR validator、publish transaction、Launch checker framework、eval fixtures。
- Acceptance criteria：
  - policy source/version／replacement coverage是publish gate。
  - endpoint probe/effective capability/EU API/free Intern/rolling alias gates均生效。
  - unknown使用唯一`isGlobalOnlyEligible(...)`；authorable availability class與coverage projection均不可放寬。
  - readiness validator依§1.5全部evidence導出狀態；draft/`executable:true`/model modality不得單獨投影READY。
  - generation缺preview/download/quality/lifecycle、rate card未驗或ArtifactContract未closed一律block。
  - Auto Beta只能符合§5.8 proposed policy；Paid Crew與producer引用一律block。
  - validator可接收per-Crew snapshot-consumption evidence，但此task不宣稱all-official已完成。
- Verification：
  - Catalog/ACR validator、publish CAS、unknown predicate contract tests。

#### Task 6.3（M）— Admin Assistant 路由區 + discovery lifecycle

- Dependencies：2.5、6.1、0.4。
- Likely files：`apps/admin/src/pages/AssistantRoutes*`、Admin API client/routes、Catalog publish service、audit/RBAC tests。
- Acceptance criteria：
  - list/filter/matrix/editor/coverage badge/simulator/gap/cost-latency-quality/diff/revision history/rollback preview/audit/kill完整；coupling未決前不顯示full rollback完成。
  - sync→draft import→probe/eval/privacy/geo/rate→human promote→publish流程完成；free不可auto-primary。
  - universal只能`evidence_derived_universal` projection；Admin只能加嚴；RBAC與etag/CAS均生效。
  - consumer response零model/provider leakage。
- Verification：
  - Admin component/API/RBAC/CAS/cache/kill-switch contract tests。
  - `npm run build --prefix apps/admin`

#### Task 6.4（M）— All-official region matrix enforcement

- Dependencies：6.2，且**全部**Task 4.4 per-Crew migration slices皆完成並有snapshot-consumption evidence PASS。
- Likely files：official Crew lifecycle matrix、Launch checker rules、snapshot-consumption fixtures、incident/eval runbooks。
- Acceptance criteria：
  - 12 official Crews都有TW/HK/unknown PASS或`not_offered` evidence；任何PASS必綁定實際Quote snapshot→Queue→executor consumption proof。
  - 已遷移且evidence PASS者才可標示geo substitution／auto replacement。
  - 未遷移或evidence不完整者只能`visible_unavailable`或明示`legacy_no_substitution`；Admin、consumer、launch docs不得誤宣稱。
- Verification：
  - `npm run crew:lifecycle-check`
  - `npm run crew:incident-run`
  - `npm run assistant:official-tools-eval`
  - 逐Crew snapshot-consumption matrix tests。

#### Task 6.5（M）— Capability truth dashboard + Gap-Fill lifecycle

- Dependencies：0.5、6.2、6.3、2.6。
- Likely files：`apps/admin/src/pages/AssistantRoutes*`／CapabilityCoverage頁、Admin API/types、Catalog readiness projector、discovery/promote service、RBAC/tests。
- Acceptance criteria：
  - dashboard呈現capability×input/output MIME×region、READY/PARTIAL/GAP/OUT_OF_SCOPE與所有evidence columns/tags/blockers。
  - TW/HK/unknown/EU、expiry、replacement depth及四種geo詞彙分欄；`all_location_guaranteed`空集合如實顯示。
  - Gap-Fill Protocol每步有audit/evidence；未全PASS維持draft/aspirational，Admin不可override成READY。
  - `fixed_asset_mux`不聚合成arbitrary audio generation；「Video Voice Enhancer」顯示naming-review warning而非READY。
- Verification：
  - Admin projection/RBAC/component tests；schema-only draft、I2V-vs-T2V、fixed-BGM-vs-audio-generation fixtures。
  - `npx vitest run worker/src/catalog worker/src/admin`
  - `npm run build --prefix apps/admin`

### Phase 7：Rollout

#### Task 7.1（M）— Shadow evaluation／flags／SLO

- Dependencies：所有前述tasks；all-official宣稱另硬性依賴6.4。單Crew rollout至少依賴5.0與該Crew的4.4 slice evidence PASS。
- Likely files：env／wrangler、observability、shadow evaluator、runbook。
- Acceptance criteria：
  - flags：`GEO_ROUTING_MODE`、`ASSISTANT_ANALYZER_V2`、`ASSISTANT_ACR_MODE`、`AUTO_ROUTER_MODE`、`COMPOSITION_ENGINE_MODE`、`MODEL_ENDPOINT_PROBES`、`WEB_CONTENT_ADAPTER`、`CREW_MATERIALIZATION_V1`。
  - shadow只比較決策，不改用戶路徑、不打額外付費 provider。
  - SLO dashboard與alert完成。
  - shadow持續30天後產出各modality cost/latency p95與balanced baseline調整建議；沒有owner接受不得改policy版本。
  - old/new picker與solidity只shadow比較selection/gap，不額外呼叫provider；Official higher floor未經owner接受只記warning。
  - Phase 7只有已遷移且snapshot-consumption evidence PASS的Crew可宣稱geo substitution／auto replacement；其餘維持`visible_unavailable`或`legacy_no_substitution`。
- Verification：
  - region matrix、contract tests、staging smoke。

#### Task 7.2（M）— Immutable revision bundle + rollback proof

- Dependencies：7.1。
- Likely files：Catalog/ACR publish service、D1 migration、Admin revision history/rollback UI、OpenAPI、cache invalidator、runbook/tests。
- Acceptance criteria：
  - enforce→shadow/off不改既有 Quote snapshot。
  - 每次publish append immutable Catalog+ACR revision bundle與content hashes；不得修改歷史。
  - `rollbackToRevision(revision, etag)`以單一transaction驗全部refs/hash、防dangling、CAS head、建立新published version並寫audit。
  - commit後依新version invalidate cache；任何transaction失敗不得產生partial head/audit/cache狀態。
  - coupling未裁決前Admin/runbook不得宣稱full rollback；same-bundle僅標推薦baseline。
  - bad policy可建立新revision回到上一bundle內容；official Crew `executable:false`也是新revision。
  - in-flight Task依 frozen policy／ledger規則處理，不雙 Capture／Release。
- Verification：
  - rollback game day；etag race、missing/dangling ref、partial failure、cache purge與ledger invariant tests。

---

## 13. 必備測試矩陣

| 維度 | Cases | 核心期望 |
|---|---|---|
| Location/region | TW／HK／unknown／XX／untrusted／EU × text/image/video/audio/PDF/DOCX/mixed | unknown類只允許derived `global_only_eligible`；EU只採EU Models API evidence；完整Crew不可組成則禁止Quote |
| Dual gate | user-country pass/fail × provider account/egress pass/fail | 只有pass×pass eligible；CF country不得替代execution evidence |
| Input | text／image／video／PDF／DOCX／scanned PDF／mixed | 正確 analyzer fan-out；不一個模型包辦 |
| Routing family | Gemini primary／Luna／MiniMax／Voxtral replacements／Qwen conditional | modality與endpoint contract正確；單一Google failure不摧毀所有family |
| Planner pin | DeepSeek 0731／rolling latest／Runware fallback | production拒絕rolling alias；runtime僅同logical Runware |
| OpenAI | eligible／ineligible | ineligible從 allowlist移除；不得 US relay |
| Health | primary down／all bindings down | frozen同模型 fallback或明確 unavailable |
| Cost | replacement同價／更高 | Quote前可重算；Quote後更高必 re-quote |
| Coverage | no eligible replacement | capability gap，不能降品質／換 raw prompt硬跑 |
| Version | policy／binding／endpoint capability/price/privacy／replacement family／adapter／egress revision drift | Reserve CAS invalidates Quote；需re-probe/re-publish；Queue/provider submit fail closed |
| Privacy | ZDR endpoint有／無，data_collection deny有／無 | 無符合 endpoint即 fail，不放寬 |
| MIME | extracted text PDF／scanned PDF／malformed DOCX／mixed | deterministic-first、vision only when needed、sandbox caps |
| Malformed/media | zip bomb／nested DOCX／corrupt PDF／oversize pages／unsupported codec／long duration／high resolution | parser/decoder resource caps fail closed；零外部model call |
| Runtime | provider 403 region／timeout／moderation | 403只准同logical-model frozen binding；跨模型零呼叫並needs_requote |
| Billing | fallback within ceiling／recovery over ceiling | Capture≤ceiling；over ceiling需確認新 Quote |
| Consumer safety | all paths | 零 model/provider/canonical ID洩漏 |
| Local tool | Worker／Container／Workflow／Queue trigger | eligibility與runtime/residency分開 |
| Queue | delay beyond TTL／revision change／duplicate delivery／bad signature | 不重新猜location；失效零provider call；處理冪等 |
| Durable Workflow | expiry before submit／sleep跨expiry後poll／submit success但DB write不確定／policy安全撤回 | 首次submit需有效decision；既有job只continuation；零duplicate submit/charge；撤回進reconciliation hold |
| Race | Reserve vs policy publish／expiry at submit／concurrent retry | CAS只允許單一有效狀態；無policy bypass、雙Reserve/Capture |
| Contract | StageIntent/ArtifactContract schema／lineage／adapter fixture mismatch | replacement拒絕，不能只因role/tier/MIME相同而通過 |
| Official migration | migrated／unmigrated crewId pipeline | 前者只消費snapshot；後者不得宣稱auto-substitution |
| Rollout | off／shadow／enforce／rollback | 任一模式都不可恢復403跨模型fallback；舊dispatch不旁路 |
| Assistant funding | budget/rate-limit hit／fan-out retry | deterministic降級；平台telemetry有成本；user ledger零寫入 |
| ACR capability | 六keys／mixed per-asset／primary down／kill switch | ordered preflight；turn內只同logical fallback；kill阻擋新call |
| ACR coverage | `verified_set`／`global_unspecified`／`evidence_derived_universal`但binding geo restricted／unknown | resolver以binding effective policy與唯一predicate為準；projection不能放寬 |
| Capability truth | text/image/image-edit/I2V/mux/document vs video-understanding/ASR/audio-gen/voice/URL/3D | 精確投影§1.5 READY/PARTIAL/GAP；子能力不外推；draft/schema-only不算READY |
| Readiness evidence | published/active/runtime + adapter/executor/submit + contract + rate + tests | 任一缺失維持PARTIAL/GAP；generation再缺preview/download/quality/lifecycle即非READY |
| All-location | `global_unspecified`／`evidence_derived_universal`／`global_only_eligible`／完整國家全集 | 四詞分欄；前三者不可推導`all_location_guaranteed`；目前Worker/Crew集合為空 |
| ACR race | Catalog/ACR publish vs turn snapshot／etag mismatch／rollback | CAS重跑或drift error；不產生dangling binding ref |
| Revision rollback | old bundle／etag race／missing binding／transaction failure／cache stale | 驗refs後建立新version；歷史不改寫；失敗零partial state；cache按新version失效 |
| Assistant incomplete chain | mixed其中一asset無route／adapter mismatch | 明示text-only degraded或Grill；不得假裝已理解附件 |
| Topology | text-only／illustrated document／image-to-video／mixed URL+PDF+image | deterministic role/IO DAG、正確parallel/sequence/HITL與最少充分Worker |
| Worker Picker | no geo／tie／health race／Admin指定不合格primary | hard filter不可繞；fixed lex tuple與opaque tie-break可重現 |
| Prompt | adapter mismatch／LLM invent worker／raw prompt replacement／token overflow | 重compile+lint fail closed；worker/IO不可由LLM修改 |
| Step QA | preflight fail／post-step acceptance fail／side-effect retry | 零不合格submit；checkpoint保留；idempotent；role-forward re-quote |
| Solidity | handoff invalid／low expected success／Official proposed floor | invalid hard fail；success probability一般只warn/shadow；未接受floor不阻擋 |
| Free endpoint | 429／status non-active／endpoint disappearance／training policy drift | Intern/eval unavailable；不升格production、不靜默換free |
| Schema | valid/invalid structured output、endpoint忽略parameter、Qwen JSON mismatch | `require_parameters`與local validator fail closed；不接受近似JSON |
| URL SSRF | loopback/RFC1918/link-local/metadata/IPv6 mapped/DNS rebinding/redirect/port | 每hop重驗並阻擋；bytes/time/redirect受限 |
| URL trust | prompt injection／fake citation／robots/paywall／tool ZDR mismatch | web content不改policy；citation來自provenance；不繞限制；tool privacy獨立 |
| Auto Router allowlist | exact allowed models／wildcard／deprecated auto／model drift | 只接受pinned Auto Beta封閉pool；drift fail closed |
| Auto Router contract | provider only/order/fallback/parameters、privacy/ZDR、max_price、budget/schema | 任一未鎖或chosen model/binding/contract無法snapshot即拒絕 |
| Auto Router scope | Assistant text／Paid Crew retry／附件／3D/audio/video producer／runtime Worker create | 只允許經probe的platform-funded text fallback；其他全部hard deny |
| Attachment degradation | image/video/audio/PDF/URL chain缺一環 | 明示`text_only_degraded + Grill`；不得忽略附件或產生虛假IntentBrief |

Contract tests至少：

- Catalog policy schema／publish gate。
- resolver property tests（deny precedence、unknown、雙 gate AND、policy subset、version hash）。
- OpenRouter request body snapshot tests。
- OpenRouter models/endpoints/EU API contract probes與capability intersection property tests。
- canonical model pin／rolling alias rejection／free Intern-only tests。
- Gemini/Luna/MiniMax/Qwen/Voxtral modality、schema、context與media-limit probes。
- rejected analyzer output-modality tests（rerank/embeddings/video generation不得進IntentBrief）。
- versioned StageIntent／closed ArtifactContract + prompt adapter golden compatibility tests。
- `resolveExecutablePlan` Official/My/Assistant draft/approved replan parity與single-engine call-path tests。
- ACR schema/etag/RBAC/kill/cache/turn-snapshot與six-capability contract tests。
- Current Capability Truth Table fixture tests：schema-only、stub、missing rate/contract、I2V≠T2V、mux≠audio generation、generation delivery/lifecycle evidence。
- `all_location_guaranteed` full-country-set property tests；確認`evidence_derived_universal`／`global_only_eligible`皆不能代入。
- Auto Beta exact `allowed_models` drift、provider/privacy/price/schema/budget、pre-submit snapshot與actual chosen model/binding/contract CAS-finalize tests。
- Auto Beta不得補3D/audio/video/image/附件能力、不得進Paid Crew runtime/Quote recovery、不得runtime建立Worker。
- attachment chain missing tests：zero silent ignore，固定Role-forward degraded/Grill。
- Catalog draft／roster modality／`executable:true`不可投影READY。
- missing contract/rate/generation preview-download fixtures分別穩定回`ARTIFACT_CONTRACT_MISSING`、`RATE_CARD_UNVERIFIED`、`GENERATION_PREVIEW_UNAVAILABLE`；unsupported producer回`OUTPUT_MODALITY_UNSUPPORTED`。
- `evidence_derived_universal` vs `global_unspecified` vs derived `global_only_eligible` property tests。
- unknown多binding中任一slot無完整chain時穩定回`NO_GLOBAL_ONLY_COMPLETE_CHAIN`，不得以其他slot或coverage projection補位。
- TopologyCompiler四fixtures、WorkerPicker hard/lex/tie與selection-evidence snapshot tests。
- PromptContract lint/schema/token/injection/redaction與replacement recompile tests。
- StepManifest pre/post QA、side-effect/idempotency與CrewSolidity hard/warn tests。
- materialization→Quote→Reserve→Queue→Task snapshot immutability與candidate-order tests。
- Reserve invalidation CAS race tests。
- Queue signature/TTL/revision/audience/duplicate-delivery tests。
- Durable submit vs poll/fetch/finalize、Workflow sleep跨TTL、provider idempotency lookup、reconciliation hold與Reserve/Capture/Release invariant tests。
- immutable revision bundle hash/ref、`rollbackToRevision` CAS/new-version/audit/cache/dangling-ref tests。
- region-403 no-cross-logical-model regression tests。
- Quote ceiling／needs_requote ledger invariant tests。
- preflight provider-call cost累計與Capture ceiling tests（含fan-out、partial failure、retry）。
- malformed/zip bomb/media decoder resource-limit tests。
- URL SSRF/prompt-injection/citation provenance tests。
- Official Crew lifecycle region matrix與per-Crew snapshot-consumption tests。

---

## 14. 風險、替代方案與 Grill questions

### 14.1 主要風險與緩解

| 風險 | 影響 | 緩解 |
|---|---|---|
| provider terms快速變動 | policy stale | source/version/expiry、Admin warning、定期人工 review、fail closed |
| IP country訊號未知／不可信 | false allow／deny | 不猜VPN、不永久建profile；只允許derived `global_only_eligible`且要求完整Crew |
| unknown導致轉化下降 | 使用者無法 Quote | Marketplace仍可見但禁Quote；只提供predicate通過能力，不放寬restricted AI |
| replacement品質不等價 | first-run fail／品質下降 | versioned StageIntent、closed ArtifactContract、adapter golden tests、quality gate |
| policy過度複製 | drift | top-level registry + refs + effective projection |
| OpenRouter預設 fallback繞過contract | privacy／geo事故 | 顯式 provider object、allowlist、snapshot contract tests |
| Queue／Workflow執行地理誤判 | residency違規 | trigger-specific runtime metadata；restricted path staging proof |
| analyzer成本暴增 | 平台成本失控 | deterministic-first、頁／frame caps、cache、fan-out budget |
| Gemini的`omni_modal_capability`被誤讀成coverage universal | Google outage/geo gap使所有附件失效或錯放行 | capability/coverage/all-location分欄；MIME family保留Luna/MiniMax/Voxtral replacements；document deterministic-first |
| model宣稱能力高於endpoint實際能力 | schema/media/runtime失敗 | effective capability取交集、contract probe、exact endpoint snapshot |
| rolling alias／endpoint/pricing漂移 | Quote不可重現或超ceiling | production pin、capability/price hash、expiry、invalidate/re-publish |
| free endpoint 429／消失／記錄政策變更 | 不可靠或privacy事故 | free只Intern/eval；禁止production primary與silent free fallback |
| Qwen單一Alibaba endpoint | failure domain/region缺口 | conditional；video/JSON/TW/HK/EU live probe未過不publish |
| URL fetch SSRF／DNS rebinding | 內網/metadata洩漏 | 每次DNS與redirect重驗、網路egress deny、OWASP測試矩陣 |
| Web prompt injection／假citation | policy/tool hijack與錯誤歸因 | UNTRUSTED delimiter、tool allowlist、citation只取provenance |
| shadow記錄敏感資料 | privacy風險 | reason codes／country bucket，不記 prompt/IP |
| decision TTL太短而尚未submit的Queue常過期 | 不必要re-quote | TTL與submit queue latency/SLO協調；已記錄job另走continuation；不可用延長TTL換取繞過revision |
| Workflow sleep跨TTL後誤重送submit | 重複provider job／重複計費 | 首次submit與job continuation分態；durable job id + unique idempotency + single ledger owner |
| 安全撤回撞上既有provider job | artifact/ledger狀態不一致 | 停止新submit；既有job進reconciliation hold，由ADR-0013 owner收尾 |
| 舊official pipeline旁路snapshot | substitution無效／政策事故 | per-Crew migration flag與snapshot-consumption gate；未遷移不得宣稱支援 |
| ACR與Catalog非原子版本 | dangling refs／turn不可重現 | 推薦同`catalog_version`原子publish；若獨立版則cross-version FK + two-phase CAS |
| rollback只移動單一registry或改寫歷史 | dangling refs／不可稽核／cache混版 | immutable revision bundle；transactional new publish version、ref validation、audit與versioned cache purge |
| coverage手勾universal | unknown或restricted使用者被錯放行 | 只允許`evidence_derived_universal` projection；binding effective policy永遠優先 |
| Worker availability class被誤當unknown gate | `global_unspecified`被放行 | 禁止authorable availability class；唯一`isGlobalOnlyEligible`逐binding predicate與expiry tests |
| CompositionEngine成為單一blast radius | 所有Crew無法materialize | pure deterministic stages、versioned fixtures、shadow parity、快速回舊engine但不放寬hard gates |
| soft rank頻繁調權重 | selection不可重現／營運操控 | proposed fixed lexicographic order、version bump、audit與shadow |
| success probability被當真實保證 | 錯誤拒絕或虛假信心 | 一般Crew只warn/shadow；校準前不作hard gate |
| schema/roster/`executable:true`被誤讀為READY | Quote後才發現無executor/rate/artifact delivery | implementation evidence truth projection + publish hard gate |
| I2V/mux子能力被外推成T2V/audio generation | 錯配Crew與虛假產品承諾 | capability key + MIME IO + kind精確分類；partial不外推 |
| `global_only_eligible`被宣稱all locations | 法務/供應商coverage誤述 | `all_location_guaranteed`獨立full-country-set proof；目前空集合 |
| Auto Beta chosen model/provider漂移 | Assistant輸出不可重現、privacy/price越界 | exact pool/constraints + actual chosen snapshot；無法snapshot即fail closed |
| `cost_tier`被當USD ceiling或ZDR被當region | 超預算／錯誤residency宣稱 | `max_price`+Assistant budget；geo execution evidence獨立 |
| 「Video Voice Enhancer」名稱高估mux-only實作 | consumer/營運誤解現有能力 | §18 spec/product naming review；稽核前維持voice enhancement GAP |

### 14.2 替代方案

1. **只在 Worker 放 `allow_location`**：拒絕。太模糊、重複 SSOT，無法表達 endpoint processing／privacy。
2. **永久保存 account service country**：拒絕（本輪產品裁決）。使用短效request-derived signed decision；unknown只允許每slot具有derived `global_only_eligible` binding chain。
3. **只靠 provider 403 runtime fallback**：拒絕。會先 Quote／Reserve後才失敗，首跑成功率差，也可能違規呼叫。
4. **固定所有 Workers到 US**：拒絕。Placement不改 user eligibility，也不是 provider residency。
5. **每個 Crew預先發行 TW/HK版本**：不推薦。template爆炸、prompt與政策 drift；應在 Quote前materialize。
6. **Planner自己選合法模型**：拒絕。政策不可由 probabilistic LLM裁決。
7. **Gemini Flash-Lite包辦所有附件**：拒絕。雖最接近`omni_modal_capability` analyzer，仍有Google單一failure domain、EU/geo與document extraction成本問題。
8. **free model作production primary**：拒絕。rate limit、availability與privacy contract不符合；只允許Intern/eval。
9. **Embedding/reranker/generator作IntentBrief analyzer**：拒絕。輸出契約分別為embeddings/rerank/video，不是text observation。
10. **OpenRouter預設provider routing**：拒絕。其fallback與parameter defaults會造成endpoint、價格與privacy漂移，必須snapshot硬限制。
11. **把Assistant defaults寫進`model_routes`**：拒絕。會混淆platform-funded turn policy與Worker/Quote/rate SSOT；使用獨立ACR refs。
12. **Official/My/Assistant/replan各自做picker**：拒絕。會產生不可比較selection與recovery；共用`CrewCompositionEngine.compose()`。
13. **Admin手動勾universal或指定不合格Worker**：拒絕。coverage只能由evidence推導，hard filter不可override。
14. **用schema/modality/stub/`executable:true`宣稱READY**：拒絕。必須同時通過§1.5 implementation evidence，generation另需交付與lifecycle證據。
15. **把`global_only_eligible`或`evidence_derived_universal`稱為all locations**：拒絕。`all_location_guaranteed`需要產品服務國家全集證據。
16. **用Auto Beta填補Paid Crew runtime或附件/producer缺口**：拒絕。其動態選模不可替代published Worker、closed contract與Quote snapshot。

### 14.2A 已確認產品裁決（不得重新開放）

- user-country product gate與provider account/egress execution gate都必須通過。
- Official、My Crew、Assistant draft與approved replan統一使用`resolveExecutablePlan`→`CrewCompositionEngine.compose()`。
- country unknown／XX／不可信時只允許每slot具有derived `global_only_eligible` binding chain；完整Crew可組成才繼續，否則顯示不可用且禁止Quote。
- Quote前可自動跨logical model／職級替換並完整重算；Quote後只准同logical-model binding fallback，跨模型必須re-quote。
- location不寫永久profile；只有短效policy decision與聚合telemetry。
- Marketplace無完整相容鏈仍顯示Crew，但標示地區不可用且禁止Quote。
- URL已納入ACR scope，但在SSRF/privacy/probe PASS前proposed default disabled。
- WorkerPicker fixed lexicographic順序與一般Crew success-probability warn+shadow為proposed defaults；不是額外open question。Official較高solidity floor未經owner接受前也只shadow。

### 14.2B Proposed policy defaults（不新增產品 Open Question）

- Auto Router：Admin discovery + zero-paid-call shadow + 經probe的Assistant platform-funded text-only fallback；固定exact allowed models與完整provider/privacy/price/budget/schema contract。禁止Paid Crew runtime/Quote recovery。
- Assistant附件鏈失敗：`text_only_degraded + Grill`；不可默默忽略附件、假裝理解或交由Auto Beta補洞。
- 未runtime-ready能力維持draft/aspirational；roster/schema/modality/`executable:true`不構成READY。
- audio/3D未來是否進產品roadmap屬§18 ownership/backlog triage，不是本計畫第三個產品Open Question，也不授權本輪實作。

### 14.3 產品 Open Questions（僅兩項）

#### 14.3.1 Open Question 1：ACR version coupling

選項：

- A. ACR與Catalog共用`catalog_version`並原子publish（**推薦**）：最簡單，不產生dangling model/binding refs，rollback一致。
- B. ACR獨立版本：發布更靈活，但必須cross-version reference constraints、two-phase CAS與雙份rollback/runbook。

待owner接受前，implementation plan以A作proposed default，但Proposed ADR不得寫成已決定。

#### 14.3.2 Open Question 2：balanced budget（推薦但待 owner 接受）

balanced baseline：

- text US$0.01／turn；
- image/file US$0.03／turn；
- audio/video US$0.10／turn；
- session US$0.50；
- fan-out最多4 provider calls；
- text p95 8秒、附件p95 20秒。

超限策略與§5.0一致：縮頁／frames／resolution、deterministic extraction或要求縮小附件；不得silent free fallback、忽略附件或降低privacy。先以shadow telemetry跑30天，再依cost/latency p95提出版本化調整，由owner明確接受後才成為active policy。

---

## 15. ADR／spec 治理

### 15.1 必須新增 Proposed ADR

建議新增 **ADR-0015: Geo-aware Assistant and Worker Routing**，初始狀態只能是 `Proposed`，不可因本計畫存在就假定 accepted。ADR應裁決：

- 四維位置模型；
- policy registry／binding SSOT；
- 短效request signal與signed policy decision規則（不永久保存country）；
- user-country與provider account/egress雙 gate；
- unknown唯一`isGlobalOnlyEligible(...)` derived predicate與禁止authorable Worker availability class；
- deterministic allowlist；
- Official/My統一`resolveExecutablePlan`、official executor migration seam；
- 獨立`assistant_capability_routes`、六capabilities、coverage evidence、discovery/promote/kill與version coupling；
- `CrewCompositionEngine`唯一deep module、deterministic topology/picker、PromptContract、StepManifest、selection evidence與solidity；
- replacement／Quote ceiling；
- OpenRouter privacy／geo contract；
- model-level/endpoint-level capability、canonical pin、free Intern與EU models API gates；
- Current Capability READY evidence、`all_location_guaranteed`語意與Gap-Fill lifecycle；
- Auto Beta限定Assistant text fallback、chosen-route snapshot與Paid Crew/runtime producer禁令；
- URL/WebObservation adapter、SSRF與web retention/ZDR分離；
- Assistant balanced budget baseline的owner acceptance與30天調整流程；
- immutable Catalog+ACR revision bundle、new-version transactional rollback與「coupling裁決前不得宣稱full rollback」；
- rollout／rollback。

### 15.2 既有 ADR需 amend

- **ADR-0008**：明確移除現有region-403跨logical-model fallback；新增「Quote前 replacement family materialization」與「Quote後只准同logical-model frozen binding、跨model必re-quote」，並要求 OpenRouter fallback contract。
- **ADR-0011**：Official Markets publish gate新增 per-region materialization／coverage matrix；`executable:true` 不等於所有地區皆可 Quote。
- **ADR-0012**：Crew lifecycle新增 eligibility preflight、policy version、replacement contract與region matrix；Assistant eval新增 geo cases，但仍是 deterministic unpaid baseline。
- **ADR-0013**：補充Regional Services不涵蓋Queue/Cron、Workflow trigger execution location需獨立證據；明分首次submit（decision有效）與已記錄job continuation（task/stage snapshot + provider job/idempotency），安全撤回進single-ledger-owner reconciliation hold；本計畫不擴既有pilot Crew/stage。

### 15.3 需 amend 的 specs／docs

- `CONTEXT.md`：Worker gate擴為 runtime + policy + circuit；維持 consumer隱藏 model ID。
- `plan/architecture.md`：加入PolicyResolver、ACR、Analyzer fan-out、CrewCompositionEngine、Materializer、四維位置圖。
- `plan/worker-catalog.schema.md`：policy registry、binding refs、ACR refs、immutable revision bundle、model/endpoint capability、implementation readiness evidence、`all_location_guaranteed` projection、routing families、Prompt/Step/Solidity、replacement/adapter。
- `plan/admin-panel.md`：Assistant路由區、capability truth dashboard、Gap-Fill discovery/promote、Auto policy、effective policy/coverage/solidity/publish/kill/revision rollback gates。
- `plan/openapi.yaml`：ACR Admin/turn snapshot、Auto chosen-route contract、capability coverage/readiness、revision rollback、composition gap/solidity、短效policy decision、durable job operation、analysis/WebObservation、authenticated availability/materialization、Quote invalidation/errors/snapshot versions。
- `docs/procedures/official-crew-launch-standard.md`：region matrix、prompt adapter gate與snapshot-consumption evidence。
- `docs/agents/official-crew-dev-checklist.md`：geo preflight／policy drift／Quote recovery檢查。
- 原有 `tasks/plan-worker-geo-availability.md`：應標記被 Proposed ADR／本計畫取代或縮為歷史背景；其中「request country權威、unknown fail-open、Worker override」不再建議。

---

## 16. Rollout、shadow evaluation 與 rollback

### 16.1 Flags

- `GEO_ROUTING_MODE=off|shadow|enforce`
- `ASSISTANT_ANALYZER_V2=off|shadow|on`
- `ASSISTANT_ACR_MODE=off|shadow|enforce`
- `COMPOSITION_ENGINE_MODE=legacy|shadow|enforce`
- `MODEL_ENDPOINT_PROBES=off|shadow|enforce`
- `WEB_CONTENT_ADAPTER=off|safe_fetch|firecrawl`
- `CREW_MATERIALIZATION_V1=off|shadow|on`
- `OPENROUTER_CONTRACT_ROUTING=off|on`
- `AUTO_ROUTER_MODE=off|discovery|shadow|assistant_text`

`shadow` 不得多呼叫付費模型；只對同一 Catalog／intent deterministic比較 old vs new allowlist／materialization。

### 16.2 漸進啟用

1. test／local：synthetic country/modality matrix、mock endpoint drift、SSRF corpus。
2. **先無條件移除／收斂region-403跨logical-model fallback**；此規則不受geo feature flag回滾。
3. staging：TW/HK/unknown/EU internal requests，mock provider +少量經批准 live contract probes（Qwen video/JSON/region、Gemini/MiniMax/Luna/Voxtral schema/media）。
4. shadow production：ACR對照舊Assistant routes；CompositionEngine對照舊Official/My selection；Auto Beta只用metadata/recorded fixtures評估candidate，不額外provider call，consumer仍走舊路。
5. enforce pinned endpoint allowlist／AssistantRoutePolicy；free維持Intern/eval。
6. ACR先enforce t2t，再image/document/audio/video；`url_to_text`保持disabled直到SSRF/probe PASS。
7. CompositionEngine先enforce My/Assistant draft，接著per-Crew遷移Official；只有該Crew Task 4.4完成且snapshot-consumption/solidity evidence PASS者可宣稱geo substitution／auto replacement。其餘只能`visible_unavailable`或`legacy_no_substitution`；all-official宣稱必須等Task 6.4。
8. approved replan切到同一engine；enforce Quote／Queue decision與runtime binding contract。
9. Admin ACR/Catalog publish gate與RBAC最後轉hard block；此前先warning蒐集gap。
10. production shadow telemetry滿30天後，以各modality cost/latency p95提交budget版本調整；owner接受前不改active baseline。
11. capability dashboard先以§1.5 truth table作baseline；只有Gap-Fill全部PASS的精確MIME IO子能力可從GAP/PARTIAL升READY，且`all_location_guaranteed`維持空集合直到full-country proof。

### 16.3 Rollback

- flag回 shadow/off只影響新決策；已建立 Quote依 frozen snapshot處理，若安全 policy撤回則 fail closed + Release／re-quote。
- 推薦same-bundle方案中，真正rollback只有`rollbackToRevision(revision, etag)`：在單一DB transaction內CAS current head、載入immutable Catalog+ACR bundle、驗證所有policy/model/binding/adapter refs與hash、拒絕dangling refs，然後**建立新的publish version**指回選定content；絕不改寫或刪除歷史revision。
- transaction成功後寫actor/reason/from/to/new-version audit，再以新version做cache invalidation/purge；transaction或ref validation失敗時head、audit與cache都不部分前進。
- ACR/Catalog coupling尚未owner裁決前，只能把上述same-bundle設計稱為「推薦rollback baseline」；不得宣稱full rollback已成立。若選獨立版本，須先有cross-version constraint與two-phase CAS/rollback proof。
- emergency可另publish official Crew `executable:false`或ACR capability kill；這是新的audited revision，不是修改歷史。
- CompositionEngine可回legacy只處理尚未遷移source；已materialized Quote仍依frozen plan，且legacy不得繞過hard eligibility/ceiling。
- analyzer v2失敗可回 text-only Grill，但不能忽略附件後假裝理解。
- Auto Router可回`off`；Assistant回pinned text route或text-only Grill，不得因此轉入Paid Crew、附件analyzer或producer。
- URL adapter可回off/safe_fetch，但不得關閉SSRF/prompt-injection gates；Firecrawl不可用時誠實回unavailable。
- runtime fallback contract不可因 rollback放寬 geo／privacy；寧可回 unavailable。
- rollback不得恢復已移除的403跨logical-model fallback，也不得讓未遷移official Crew宣稱auto-substitution。

---

## 17. 外部模型評估

### 17.1 方法與狀態

本輪已完成，**不再是 Pending**。評估使用 Addy Osmani agent-skills 的 `doubt-driven-development`：

1. 將本計畫的架構契約與 artifact分離；
2. 由 fresh-context **GPT-5.6 Terra Medium** 進行「只找問題、不做肯定式摘要」的 cross-model adversarial evaluation；
3. 本文件作者逐項重讀證據並依 `actionable → trade-off → noise` 分類；
4. actionable findings已回寫相關架構、vertical tasks、測試與rollout，而非只留在本章附錄。

### 17.2 Terra findings reconciliation

#### Actionable（13）

1. **永久`service_country`違反本輪privacy裁決**：已移除profile/migration設計，改為短TTL signed decision與aggregate telemetry（§4、§10.2、Task 1.2）。
2. **user-country與provider account/egress gate被混為一體**：已拆為兩個獨立mandatory gates與證據鏈（§2.3、§3.4、Task 1.1）。
3. **Official crewId硬編碼pipeline會旁路Quote replacement**：已加入explicit migration seam與「未遷移不得宣稱auto-substitution」（§7.2、Task 4.4）。
4. **Official與My Crew沒有共同resolver**：已統一為`resolveExecutablePlan`→`CrewCompositionEngine.compose()`，並擴及Assistant draft/approved replan；Quote/Task只接受其snapshot（§6.0、§7.1、Task 4.2）。
5. **Quote snapshot／Reserve drift欄位與原子性不足**：已加入immutable decision/provenance/versions/ordering/ceiling/expiry及Reserve CAS invalidation（§10.1、§11.4、Task 4.3）。
6. **Queue沒有signed decision gate**：已要求message引用audience-bound短效decision，每個首次submit驗簽、TTL、revision與snapshot binding；已記錄job則走不可重送的continuation path（§8.6、§11.5、Tasks 5.2/5.2A）。
7. **region 403跨logical-model fallback違反ADR-0008**：已提升為任何rollout前blocking removal；feature off也不得恢復（Task 5.0、§16）。
8. **replacement contract過度依賴role/tier/MIME/raw prompt**：已改成versioned StageIntent + closed ArtifactContract + adapter golden tests（§6、§8、Task 3.4）。
9. **Assistant平台成本缺治理邊界**：已新增AssistantRoutePolicy全域envelope、ACR per-capability limits、rate limit/provider cost telemetry與wallet零寫入測試（§5.0–§5.0A、Task 2.0/2.5）。
10. **public catalog與authenticated availability cache seam缺失**：已定region-neutral public cache與private/no-store Role-forward endpoint（§7.4、Task 4.5）。
11. **route上限／Worker只能加嚴不可驗證**：已加入policy lattice/subset publish proof及local tool `not_applicable`語意（§3.1、§9.3、Task 1.1/5.4）。
12. **candidate ordering沒有凍結**：已加入per-step immutable ordered binding candidates，runtime不可重排（§6.3、§8.3、Task 4.3/5.1）。
13. **缺race／queue／403／official bypass測試**：已擴充§13與對應Task 4.3/4.4/5.0/5.2/7.1。

#### Valid trade-off（1）

- **Signed decision TTL vs. Queue latency**：TTL太短會提高尚未首次submit工作的re-quote率，太長會延長stale policy風險。安全優先：submit前超時只能`needs_requote`；已durably記錄`provider_job_id`者只可poll/fetch/finalize並由single ledger owner收尾，TTL不得造成第二次submit。數值以staging SLO校準（§8.6、§14.1）。

#### Noise（0）

本輪沒有 finding 被歸類為 noise；所有13項主要finding都有repo／artifact證據並造成實質契約缺口。這不代表Terra輸出是權威，而是逐項reconcile後沒有發現依上下文可直接駁回的項目。

### 17.3 Cursor Grok 4.5 兩份設計分析

本次修訂整合使用者提供的兩份Cursor Grok 4.5設計分析；它們不是新的runtime實作，也不取代Terra adversarial findings，而是把Terra指出的policy/snapshot/contract缺口深化成可管理介面與deep module。

#### 分析A：Assistant Admin Capability Route Registry

Actionable reconciliation：

- 獨立ACR refs而非污染`model_routes`（§5.0A、Task 0.4/2.5）。
- 六capabilities、mixed per-asset、coverage evidence語意與unknown完整鏈（§5.0A、§13）。
- OpenRouter discovery→probe→promote→atomic publish、drift/free/kill（§5.0A、§9、Task 6.3）。
- Admin UI/API/RBAC/CAS/cache/turn snapshot/obs/publish gates與consumer redaction（§9–§10）。
- URL納入registry但在SSRF/probe PASS前default disabled（§5.0A、§5.6）。

Valid trade-off：ACR與Catalog同版或獨立版；保留為§14.3.1 Open Question，推薦同版原子publish。

#### 分析B：Crew Composition／Worker Picker／Prompt／Step／Solidity

Actionable reconciliation：

- `resolveExecutablePlan`外部seam + 唯一`CrewCompositionEngine.compose()`，Official/My/Assistant draft/approved replan共用（§6.0、§7.1、Task 4.2）。
- deterministic topology、hard filter + fixed lex picker、server-only selection evidence與CAS（§6.1–§6.3、Task 3.2/3.3）。
- versioned PromptContract/Adapter、replacement recompile、StepManifest與pre/post QA（§6.3/6.6、Task 3.4）。
- CrewSolidity hard validity + success probability warn/shadow、Official較高floor僅proposed（§6.7、Task 3.5）。
- 四topologies、gap/degraded語意、tests/obs/rollout（§6.1、§10.4、§12–§16）。

與Terra的reconcile結論：Grok兩份分析強化而未推翻Terra的雙gate、immutable snapshot、Queue decision、same-logical runtime fallback與無silent paid recovery。soft-rank順序與solidity floor採proposed defaults，不增加第三個Open Question。

### 17.4 GPT-5.6 Terra Medium final review

分類結果：**actionable 5、trade-off 0、noise 0**。五項都不是附錄備忘，而已同步回寫架構、pseudocode、schema、tasks、tests、risks與治理：

1. unknown/`global_only_eligible`漏洞：建立唯一derived `isGlobalOnlyEligible(...)`、禁止Worker author availability class、統一snake_case與per-slot完整鏈（§3.3A–§3.4、§5.0A、§9.3、§11.1、§13、§14.1）。
2. signed TTL × Durable Workflow：區分首次submit與已記錄job continuation，加入idempotency/reconciliation hold/單一ledger owner且不擴ADR-0013 pilot（§8.6、§10.2、§11.5、Tasks 5.2/5.2A、§13–§15）。
3. 真正rollback：immutable Catalog+ACR revision bundle、transactional `rollbackToRevision`建立新version、防dangling refs與cache partial state；coupling裁決前不得宣稱full rollback（§9、§10.2、Task 7.2、§13、§16.3）。
4. Official依賴：Task 6.2只建infrastructure；Task 6.4依賴全部4.4 migration slices；Phase 7只對evidence PASS Crew宣稱substitution（§12、§13、§16.2）。
5. 治理分類：已確認裁決移至§14.2A，§14.3僅保留兩項產品問題；Proposed ADR與營運責任改列必要審核／ownership（§14.2A–§15、§18）。

### 17.5 Universal Crew／Current Capability／Auto Router audit

本輪稽核finding均屬actionable，且已reconcile進主體：

1. **capability宣告不等於可執行**：建立Current Capability Truth Table與READY multi-evidence gate；text analysis/intent/generation、image generation/edit、fixed BGM mux為READY，其餘依實際鏈標PARTIAL/GAP（§1.5、§9–§10、Tasks 0.3/3.3/6.5、§13）。
2. **all-location被多種universal語意混淆**：拆開`omni_modal_capability`、`evidence_derived_universal`、`global_unspecified`、`global_only_eligible`與`all_location_guaranteed`；目前最後者Worker/Crew集合為空（§1.5、§3.3A、§5.1、§10.1、§13–§14）。
3. **基本Assistant附件鏈被高估**：只有純文字可可靠降級；附件必須完整MIME→preprocess→analyzer→provenance→IntentBrief，否則text-only degraded + Grill（§1.5、§5.2、§11.2、§13、§14.2B）。
4. **Auto Router不能成為runtime補洞機制**：`openrouter/auto` deprecated；Auto Beta只准discovery、zero-paid-call shadow與經probe的Assistant text-only fallback，完整constraints/chosen snapshot缺一即fail closed（§5.8、§9–§11、Task 2.6、§13–§14）。
5. **缺正式能力升格流程**：加入Gap-Fill Protocol與Admin capability dashboard；runtime不得建立Worker，draft永不投影READY（§5.9、§9、Task 6.5、§13）。
6. **產品名稱／roadmap責任需與truth對齊**：「Video Voice Enhancer」mux-only誤導與3D/audio未來scope改列§18必要審核／ownership，不增加§14.3產品問題。

本稽核未改變既有雙gate、`isGlobalOnlyEligible(...)`、ACR/CrewCompositionEngine、Quote ceiling、same-logical runtime fallback或兩項owner Open Questions。

---

## 18. 人類審核 gate

### 18.1 僅有的產品 Open Questions

- §14.3.1 ACR與Catalog version coupling；推薦same-bundle原子publish。**Decision owner：TBD（未指派）**。
- §14.3.2 balanced Assistant budget是否接受為active baseline。**Decision owner：TBD（未指派）**。

### 18.2 實作前必要審核（不是產品 Open Question）

- Proposed ADR-0015的方向、精確文字與建議編號；編號／狀態是治理步驟，不是假定已接受的產品決策。**Review owner：Architecture/ADR owner，TBD**。
- §14.2A已確認產品裁決是否完整且無語意漂移地寫入Proposed ADR。**Review owner：Product + Architecture，TBD**。
- OpenRouter privacy defaults、TW/HK/EU evidence、provider契約與expiry是否符合法務／供應商條款；不得藉review重開已確認雙gate。**Review owner：Legal/Privacy + Provider Ops，TBD**。
- SSRF/privacy/probe PASS前維持`url_to_text` disabled。**Review owner：Security + Privacy，TBD**。
- immutable revision bundle、`rollbackToRevision` transaction、dangling-ref與cache rollback game day證據；ACR coupling未決前不得標full rollback。**Review owner：Platform Architecture + SRE，TBD**。
- 每個Official Crew的snapshot-consumption evidence與Task 6.4 all-official matrix。**Review owner：Official Crew lifecycle owner，TBD**。
- 「Video Voice Enhancer」產品名稱與現況mux-only實作是否需更名／降級描述；在review完成前voice enhancement維持GAP。這是spec/product naming必要審核，不是新增產品Open Question。**Review owner：Product + UX Content + Media Runtime，TBD**。
- Current Capability Truth Table與`all_location_guaranteed`空集合是否有逐項repo evidence支持；不得用aspirational catalog覆寫。**Review owner：Catalog + Runtime + QA，TBD**。

### 18.3 責任指派／operational ownership（尚未指派）

- policy/model/endpoint source、contract probes、evidence expiry與emergency kill維護。**Operational owner：TBD**。
- URL adapter、Firecrawl採購、robots/paywall與retention作業。**Operational owner：TBD**。
- rollout flags、revision publish/rollback、cache purge、incident runbook與game day。**Operational owner：TBD**。
- ADR-0013 durable job reconciliation hold與唯一Reserve/Capture/Release ledger收尾。**Operational owner：TBD（角色須與既有ADR-0013 single ledger owner一致）**。
- Assistant平台成本SLO、30天telemetry與budget調整提案。**Operational owner：TBD**。
- 3D與arbitrary audio／ASR是否進未來roadmap、由誰提供adapter/rate/preview/lifecycle evidence。**Roadmap owner：TBD；未指派前維持GAP**。
- Gap-Fill Protocol、capability evidence expiry與Admin dashboard資料品質。**Operational owner：TBD**。

核准後才可把 §12 拆成 issues／PR；每次只做一個 S／M vertical slice，不得直接一次實作整份計畫。
