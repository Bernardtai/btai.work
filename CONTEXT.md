# btai.work

以工作室語彙呈現的虛擬 AI 創作平台；MVP 聚焦個人內容創作者，提供 **經 Official Crew Launch Standard 分期上架的可執行官方 Crew**（catalog `2026-08-03-markets-ui-v12`：Markets **`executable:true` = 12**，含 **雪景短片 live PASS**；另有 research-pool 內 10 個＋pool 外 Document Intelligence／Video Voice Enhancer）與 **Edit Crew（用戶可編輯 Crew）**，證明跨 Web／PWA／桌面可付費使用。

---

## MVP 範圍（已確立決策）

> 單一真相來源：本表 + `plan/mvp-spec.md` + `docs/adr/`（尤其 ADR-0004、0008、**0011、0014**）。

| 決策 | 內容 |
|------|------|
| 目標用戶 | 個人內容創作者 |
| 可執行官方 Crew（staged／目前 **12**） | Catalog `2026-08-03-markets-ui-v12`：全部 `executable:true` — 提案 DOCX、Idea-to-Video、社群貼文、品管 Brief、品牌視覺、照片重風格、壁紙 outpaint、插圖 PDF、Honest Knowledge Brief、Document Intelligence、Video Voice Enhancer（`official.short-video-mux`）、**雪景短片（aurora live PASS + BGM）**。新增官方 Crew 必須通過 Launch Standard 才可上架（ADR-0011）。**無第 13 個 official id**（aspirational；禁止發明）。 |
| Edit Crew | **MVP 納入**：用戶可建立／編輯／存檔／選 Worker／執行自訂 Crew；官方 Crew 仍保留 |
| 變現 | 免費試用（約 2 次雪景額度）+ 按次 Credits + Stripe Top-up（**僅 USD**）+ 月訂閱：Starter USD 9.90／1,000,000、Pro USD 29.90／5,000,000、Expert USD 99／20,000,000 Credits per billing period（ADR-0014；Stripe/UI 接線下一階段） |
| Crew 來源 | 官方模板 **+** 用戶可編輯 Crew（MVP）；Marketplace Phase 5 |
| UI | 功能型 Studio；**不用 Phaser**；showcase／像素 token；**mobile-first**；`apps/web` 含 intentional UX 原型 |
| 平台 | **Web + PWA 可安裝** + **Tauri 2 桌面**（**MVP 先 macOS only**）；同一 React build |
| 技術棧 | **Cloudflare 全核心** + **Runware + OpenRouter** 生產 AI 路由（SiliconFlow 已棄用；無 user-facing 模型名稱） |
| 同步 | `bootstrap` + `/sync/*`；**無即時／WebSocket**；focus refresh；**無 upload outbox** |
| i18n | **en、zh-TW、zh-CN**；未登入 `Accept-Language` → fallback `en` |
| 計價顯示 | 用戶只看 **Credits**；後端 **rate card**（2× 於 catalog 設價時 bake-in；公式＋ceiling 已鎖；過渡標價 = **v0 seed**，上線前依真實成本重算 2×）；Wallet：Quote→Reserve→Capture→Release（ADR-0004、0008）；月訂 Credits 以到期 bucket 為權威、Wallet 為 projection，FEFO 且 Top-up 最後（ADR-0014）；Capture 按 **rate-card 單位批次**計費（不 ceil 未滿批次） |
| 實習生 | 免費 provider 模型 → **0 Credits**；產品名 **實習生 (intern)**；**無** Worker 底薪 |
| Worker 選擇 | Build／Edit：**職級 only**（實習生／中級／高級等）＋ Role-forward；**永不**暴露 model ID |
| 官方 Crew binding | 官方文字（writer／researcher／QI／planner）→ **Workers AI** `@cf/zai-org/glm-4.7-flash`（OpenRouter 非官方預設；同 logical model 才可 fallback）；雪景 I2V／Seedream／Riverflow → **Runware**；assembler／mux／document-intelligence → **local_tool** |
| 首批 Worker | MVP 先定義官方 Base Worker（v0 roster；**每位 = 單一邏輯模型**；id=`{role}.{tier}.{model-slug}`；同職稱可多名；含 Intern 0 Credits）；詳見 `plan/worker-roster.md` + `plan/worker-catalog.json` |
| MVP 頁面 | Landing、Login、**Home／Markets／Execute／Edit Crew／Tasks／Wallet**（主路徑）、Profile；**Chats = 真 Assistant**（`/app/chats`；Home 仍 `/app`）；訂閱 ledger foundation 已納入，訂閱 Checkout／Portal／React UI 下一階段接線 |
| Chats／Assistant | **MVP in-scope**：Grill（單題＋options＋recommendation；夠清楚可 0 題）→ 從 **runtime_ready ∧ ¬circuit-open ∧ geo-eligible allowlist**（`GEO_ROUTING_MODE=enforce` 時；缺 country → market tier `asia_primary`，見 ADR-0015）排出 sequential `crew_plan`（`worker_ref`＋`prompt`＋`reads[]`/`writes[]`；**不**硬綁官方 recipe）→ server 驗證 Artifact handoff → 存 private My Crew → Quote／Task；官方 Crew 匹配仍可作加速／regression。Planner = **A-server** Workers AI primary `@cf/zai-org/glm-4.7-flash` → Runware fallback `deepseek:v4@flash`（**非** OpenRouter／Gemini）；用戶只見 Role-forward（**永不** model ID）；同步 **C-hybrid**（local cache + focus pull；無 WebSocket）。Chat inline preview／download = Phase 2 |
| Assistant 計費 | Assistant 回合 = **平台成本**（**不**扣用戶 Credits／不進 Quote）；draft／My Crew **執行**仍走正常 Quote→Credits |
| My Crews | **專用 Crew CRUD API**（`/v1/my-crews`＋`POST/PATCH/DELETE /v1/crews`）+ bootstrap `my_crews`；`visibility: private\|public`（預設 private；public = opt-in 進 Assistant 搜尋）；steps 存 opaque `worker_ref`＋Artifact `reads`/`writes`；存後編輯一律 server 驗證 **runtime_ready**＋handoff；**不**經 `/sync/mutations` |
| Worker 執行閘門 | Planner／My Crew Quote 可見條件：`active ∧ runtime_ready ∧ published ∧ ¬draft ∧ ¬circuit-open`（影像／影片 binding）∧ **geo-eligible**（ADR-0015；`unknown`→`asia_primary`；flag `GEO_ROUTING_MODE`）。`executable` **單獨不足**。Day 1 ready：researcher j/s、**writer mid（Gemini + asia-safe DeepSeek）**、text_normalizer、transcript_cleaner、quality_inspector、**document_assembler（md→pdf；可選 embed PNG/JPEG）**、**animator mid Seedance（I2V ≤5s 480p）**、**graphic_designer junior Seedream（T2I 靜圖／壁紙）**、**image_editor mid Riverflow（I2I 風格／指示修圖）**、**image_converter（PNG fit／crop；HITL append）**、**image_extender（outpaint；HITL append）**。無圖 PDF＝writer→assembler；有圖＝writer→designer→assembler（嵌入插圖）。需插圖但無健康 designer → **capability gap／Grill**（**禁止**靜默降成純文字 PDF）。影像失敗 → **先問用戶**再 retry／swap 相容 worker／replan_remaining（新 Quote；保留 Markdown checkpoint；**禁止**靜默付費 recovery）。Region-403 → 同 logical model binding 或 `WORKER_GEO_UNAVAILABLE`／`NEEDS_REQUOTE`（**禁止**跨模型 silent recovery）。Geo deny（Quote 前）可附同 capability class 的 `suggested_worker_refs`（須用戶改 Crew／requote；**禁止** silent swap） |
| 認證 | Google OAuth；Desktop **`btai://auth/callback`** |
| 付款 | Stripe Top-up `topup_1m`（USD only）保留；月訂方案與 expiring bucket 契約已鎖（ADR-0014），`invoice.paid` 為唯一月訂 grant；worker Checkout／Portal／webhook／React Profile 訂閱頁已接線，受 `SUBSCRIPTIONS_ENABLED` 閘控購買入口；已遷移 user 的 bucket writer／expiry 為 one-way |
| Admin | **`admin.btai.work`** 獨立營運台（ADR-0009）：**`admin_users`＋username／password**（與 consumer Google **完全分離**；**非** `users.is_admin`）；首帳 bootstrap 自 **`ADMIN_LOGIN`／`ADMIN_PASS`**；全螢幕、**無** responsive、UI **固定 zh-TW**（無 i18n）；區：**Users／Workers（含 Model＋rate＋abilities）／Crew／Usage（先空殼）**；Catalog **draft→publish**（唯一寫入＝Catalog 深模組） |
| 開發順序 | **①** 鎖定 Worker／Model catalog 規格與 seed → **②** Backend Catalog＋AdminAuth／Admin API → **③** Admin UI → **④** 再 consumer OpenAPI／adapters／前端（GAP-26 仍要做，但排在 Admin 寫入路徑之後或並行契約） |
| 時程 | **12–16 週**（已接受） |
| 本 sprint | **Catalog／Admin 軌優先**（GAP-29／30）；同時修訂 contracts（GAP-26）；consumer 前端完整化在 Admin 可管 Worker 之後 |
| 驗收 | 內部 QA + beta 測 **macOS Tauri**；Web/PWA/三語/跨裝置 checklist（見 `mvp-spec.md`）；Admin：`admin_users` 登入後可 draft→publish 改 Worker／rate／abilities |
| P0 執行確認 | **✅ Q12 完成**（2026-07-25）：secrets **暫不輪換**（accepted risk）；雪景 prompt + 音樂後處理定稿；PDF prototype 規格就緒 |
| 雪景後處理 | I2V 輸出 **靜音** → 疊加 `design/snow/music.mp3` → R2（ADR-0007） |
| 雪景測試素材 | `design/snow/` — 10 JPG + `music.mp3` |

詳細規格：`plan/mvp-spec.md`。架構：`plan/architecture.md`。缺口：`plan/mvp-spec-gaps.md`。Worker 名單：`plan/worker-roster.md`。Admin：`plan/admin-panel.md`。Prototype：`plan/prototype-snow-scene.md`、`plan/prototype-pdf-crew.md`。ADR：`docs/adr/0003`–`0009`、**0011**、**0012**、**0013**（durable media／Workflows）、**0014**（月訂閱／expiring buckets）、**0015**（geo-aware routing／`asia_default_capability_closed`）。

**Official Crew lifecycle（ADR-0012）：** `worker/src/crew-lifecycle/` + `npm run crew:lifecycle-check`；incident：`npm run crew:incident-run`；Assistant unpaid eval：`npm run assistant:official-tools-eval`（production-path baseline，非智力分數）；checklist：`docs/agents/official-crew-dev-checklist.md`。

**Durable generation（ADR-0013，pilot only）：** 目前僅 `official.photo-restyle-size-pack` 完整 Workflow submit/check/sleep；flag `GENERATION_ORCHESTRATOR`（預設 off＝legacy）+ `GENERATION_WORKFLOW`。其餘 long media 仍 legacy，不可宣稱已耐久。Runbook：`docs/tasks/long-running-generation-runbook-2026-08-02.md`。

---

## Language

**Studio**:
登入後的創作工作區；MVP 為功能型 Web／PWA／Desktop 介面，非 Phaser 遊戲場景。
_Avoid_: 主工作室（Phaser 語境）、game world

**Landing**:
未登入的產品介紹與登入入口頁。
_Avoid_: 首頁（泛稱）

**Crew**:
由一個或多個 Worker 步驟組成的可執行工作流；MVP 含官方 Crew 與用戶可編輯 Crew。
_Avoid_: 工作流（泛稱）、pipeline（技術語）

**官方 Crew**:
由平台建立、發布且對所有用戶可見的 Crew（雪景、PDF 等）。
_Avoid_: 系統模板、內建流程

**Edit Crew**／**My Crew**:
用戶建立或編輯的 Crew（選 Worker、調步驟、存檔、執行）；**MVP in-scope**；預設 `visibility=private`，可 opt-in `public` 供 Assistant 搜尋（private 永不入搜尋）。EN *Edit Crew*／*My Crews*。
_Avoid_: 僅 Phase 2、Marketplace（後者仍 Phase 5）；把所有 My Crew 當公開

**Chats**／**Assistant**:
登入後 `/app/chats` 的創作助理（釐清 → 匹配公開 Crew → 可選 B-draft）；與 Home `/app` 分開；平台計費、不扣用戶 Credits。EN *Assistant*／*Chats*。
_Avoid_: 把 Chats 當 UX 原型 only；在 UI 顯示 Planner model ID

**Worker**:
具備特定 AI 能力的**角色**單元（作家／QA 等）；**每位 Worker 綁定恰好一個邏輯模型**（可多 provider binding）；可搭配工作室人名。同職稱／職級可有多名員工。Crew step 引用 Worker version。用戶選 **職級**（實習生／中級／高級等），模型僅後端／Admin。名單：`plan/worker-roster.md`。
_Avoid_: Agent、bot；在 consumer UI 顯示模型名稱／model ID；以 role.tier  alone（如 `clerk.intern`）當唯一身分

**Base Worker**:
平台提供的唯讀官方 Worker 模板；綁定 model／provider 僅 server-side。
_Avoid_: 預設角色、系統 Worker

**Custom Worker**:
用戶由 Base Worker 複製並深度改寫的私人 Worker（**MVP 可不做**；Edit Crew 先選既有 Base Worker）。
_Avoid_: 與 Edit Crew 混稱

**實習生**（Intern）:
對應免費 provider 模型的產品職級；用戶看到 **0 Credits** 與「實習生」名稱，不看模型名。
_Avoid_: free tier model、$0 API model（用戶文案）

**雪景短片**（Markets live／featured_rank 12）:
官方可執行 Crew（`official.snow-scene-short`）；單步 I2V，輸出約 5 秒 480p 雪景氛圍影片；先讀圖判斷人物或環境，動態飄雪（非靜態 overlay）；I2V 後經 `video_processor` mux 平台 BGM（unbound 時可 `mux_deferred`／silent，UI 須明示）。**不保證 face lock**；保留度以 PSNR／人工 rubric 驗收。EN *Snow Scene Short*。**現況（2026-08-02）：** aurora 景觀 source live PASS + blind 4.8；sample 非 scaffold、含音軌；建議無人景觀來源以降低 moderation 風險。歷史：人像 `design/snow/*` 曾 moderation FAIL（不得 scaffold grandfather）。
_Avoid_: 雪花濾鏡、snow filter；宣稱保證鎖臉／face lock；把歷史 scaffold／moderation fail 當現況

**可編輯商業提案工作室**（相容 ID `official.structured-pdf-studio`）:
MVP 可執行官方 Crew #2；由 Structured PDF Studio 演進；三 step（作家 → 平面設計師 → 文件組裝員），輸入文字貼上或可選 .md，**主輸出可編輯 DOCX**（OOXML 原生文字／標題／圖片）；PDF 僅 reference／preview。EN *Editable Business Proposal Studio*。
_Avoid_: 把 PDF 稱為可編輯主成品；文件轉換器

**靈感概念短片**:
MVP 可執行官方 Crew #3（`official.idea-to-video-concept`）；文字 idea → creative brief／單鏡 shot plan → style-frame PNG → I2V 約 5 秒 MP4。**不是純 T2V**；不承諾多鏡頭、旁白或長片。EN *Idea-to-Video Concept*。
_Avoid_: 長片製作、多鏡頭成片、旁白保證

**結構化 PDF 工作室**:
舊稱；見 **可編輯商業提案工作室**（相容 ID 不變）。
_Avoid_: 作為新產品名繼續宣傳 PDF 為唯一成品

**動畫師**:
執行 Image → Video 的官方 Worker（`animator.mid.seedance-2.0-fast`；legacy `animator.standard`）。
_Avoid_: 視頻生成師（該稱呼保留給 Text → Video）

**Execute**:
用戶上傳輸入、確認 Quote 並啟動 Task 的頁面／流程。
_Avoid_: Run、執行頁（可混用時以 Execute 為準）

**Task**:
一次已確認的 AI 執行實例；有狀態機與 Credit 預留。
_Avoid_: Job、run（技術語）

**TaskStep**:
Task 內的單一步驟；雪景 1 step；PDF Crew 3 steps。
_Avoid_: Stage、phase

**Quote**:
執行前的報價；含預計 Credits、最高預留（`max_units × rate`）、過期時間；不扣款、不呼叫 AI。
_Avoid_: 估價、preview price

**Reserve**:
執行前從 Wallet 預留最高 Credits 的帳本操作。
_Avoid_: Hold、freeze

**Capture**:
Task 成功完成後，將預留 Credits 結算為實際消耗（依 rate card × usage，按 **單位批次**計費、不 ceil 未滿批次；≤ ceiling）。帳本／顯示可為整數 Credits。
_Avoid_: Charge、deduct（口語可說「扣款」，帳本術語用 Capture）

**Release**:
Task 失敗或取消時，將未使用的預留 Credits 退回可用餘額。
_Avoid_: Refund（Refund 保留給 Stripe 退款）

**Credits**:
平台內**用戶-facing** 計價單位；購買、Wallet、Quote、結算皆顯示 Credits。
_Avoid_: 在 UI 用 Token、點數、積分

**Rate Card**:
後端 per-model 費率（例 `30 Credits / 1,000 tokens`）；可多卡（input／output）。**2× markup 於 catalog 設價時 bake-in**。設價基準 = 最貴 provider 成本 × 2。計費以 rate-card **單位批次**為準（例每 1k tokens），**不**對未滿批次做 ceil。過渡數字 = v0 seed。
_Avoid_: 在 UI 顯示 USD 成本、live FX

**Price Profile**（過渡／deprecated）:
舊固定能力費率 key；新規格以 Rate Card 為準；文件／seed 過渡期可雙讀。
_Avoid_: 新設計以 Price Profile 為主敘事

**USD_PER_CREDIT**:
Top-up 匯率常數（例 USD 12 → 1,000,000 Credits）；與 rate card 分離。
_Avoid_: 與 Capture 時 live USD 重算混淆

**Provider Token**（內部）:
AI provider 回傳的計費單位（tokens、秒數、張數）；僅後台與 `task_steps.provider_usage_json`；**不顯示給用戶**。
_Avoid_: 與 Credits 混用於 UI

**Provider Binding**:
Logical model 綁定到具體 provider（Runware／OpenRouter 等）；預設最快＋最便宜；fallback = 同模型不同 provider。
_Avoid_: 用戶可選 provider

**Wallet**:
用戶 Credits 餘額（可用、預留）與加值入口。
_Avoid_: 帳戶、balance page

**Top-up**:
一次性 Stripe 購買、永不失效的 Credits；在 bucket 消耗順序最後。
_Avoid_: 充值、儲值（UI 可用「加值 Credits」）

**Subscription**／**月訂閱**:
每 billing period 由 `invoice.paid` 發放 Credits；Starter／Pro／Expert 三方案。Credits 於 period end 到期、不 rollover；方案切換下期生效、無 proration。
_Avoid_: 把月訂 Credits 當永不失效 Top-up；以 Checkout completion 發月訂 Credits

**Credit Bucket**（內部）:
一筆具來源、grant key 與可選到期日的 Credits grant；`granted = available + reserved + captured + expired`。Reserve 採 FEFO 並保存 allocations；Wallet 僅為 bucket sums projection。
_Avoid_: consumer UI 顯示 bucket 細節；Reserve 後重新挑 bucket

**試用 Credits**:
新用戶註冊贈送的 promotional Credits（約 2 次雪景執行額度）。
_Avoid_: 免費額度、bonus token

**Asset**:
用戶上傳的輸入檔案（MVP：照片）。
_Avoid_: 檔案、upload（動詞時可用「上傳」）

**Artifact**:
Task 完成後的輸出作品（MVP：MP4 影片或 PDF）。
_Avoid_: 成品檔、output file

**Model Route**:
Server-side 將 capability／logical model 解析到 provider binding；用戶不可見。
_Avoid_: 模型選擇、LLM config

**Capability**:
AI 能力類型（如 Image → Video）；與 Model Route 分離。
_Avoid_: 功能、feature flag

**Model Ability**:
Logical model 的可宣告選項／旗標（例 vision、thinking、structured output、其他 options）；Admin 可編輯；執行層依此組 request；**不**對一般用戶展示 raw 旗標。
_Avoid_: 與 Capability（模態大類）混稱；在 consumer UI 顯示「支援 thinking」技術字樣（除非產品另定職級文案）

**Admin**／**Admin Panel**:
營運後台（`admin.btai.work`）；管理 consumer 用戶、官方 Worker／Model／rate／abilities、官方 Crew 與（後期）Usage；**`admin_users` 獨立登入**（username／password；bootstrap：`ADMIN_LOGIN`／`ADMIN_PASS`）；Catalog **draft→publish**；UI 固定 zh-TW。
_Avoid_: 嵌在 Studio 的 `/admin` 路由、`users.is_admin`、consumer Google session、一般用戶設定頁

**AdminUser**:
`admin_users` 表中的營運帳號；與 consumer `users`（Google OAuth）分離。
_Avoid_: 把創作者帳號提權成 admin、`is_admin` 旗標

**Catalog**／**Markets**:
官方 Crew（及 Worker）的瀏覽列表頁；前端路由 `/app/markets`。
_Avoid_: 商店、marketplace（Marketplace 為 Phase 5 交易市場）

**Bootstrap**:
App 首次載入時一次取得 user、wallet、locale、feature flags、active tasks、**My Crews 列表**（唯讀快照）的 API。
_Avoid_: 與 `/sync` 混淆（bootstrap 全量快照；sync 增量）；用 bootstrap 取代 Crew CRUD 寫入

**Sync**:
客戶端以 cursor 拉取伺服器變更、以 outbox 提交可同步實體（偏好等）；**不含** Wallet 餘額寫入；**不含** My Crews 寫入（Crew 用專用 CRUD）。
_Avoid_: 把 Task 執行當成 CRDT 同步；用 `/sync/mutations` 存 Crew

**PWA**:
可安裝的 Progressive Web App；manifest + service worker + 安裝提示。
_Avoid_: 與 Tauri Desktop 混稱（兩者並存）

**Idempotency-Key**:
客戶端為 mutation 提供的去重 key；重送請求不得重複扣款或建 Task。
_Avoid_: request id（後者為追蹤用）

**Polling**:
客戶端定時請求 Task 狀態以更新進度；MVP 不用 WebSocket。
_Avoid_: 輪詢 API（口語可說輪詢）

**Queue**:
Cloudflare Queue；非同步執行 I2V，避免 HTTP 長時間阻塞。
_Avoid_: 任務佇列（泛稱時可接受）

---

## 參考文件

| 文件 | 用途 |
|------|------|
| `plan/mvp-spec.md` | 現行 MVP 規格 |
| `plan/architecture.md` | 部署／AI／sync 拓撲 |
| `plan/mvp-spec-gaps.md` | 開放缺口 |
| `plan/README.md` | plan 閱讀地圖 |
| `plan/worker-catalog.json` | Canonical Worker／route seed |
| `plan/worker-catalog.schema.md` | Catalog 欄位（bindings + rate cards + abilities） |
| `plan/admin-panel.md` | Admin 四區與 API 表面 |
| `plan/prototype-snow-scene.md` | I2V + role_prompt |
| `plan/prototype-pdf-crew.md` | PDF Crew 規格 |
| `plan/design-reference.md` | UI token 與元件 |
| `docs/adr/0008-multi-provider-routing-credit-rate-cards.md` | 多 provider + rate card |
| `docs/adr/0009-admin-subdomain-rbac.md` | admin.btai.work + Admin RBAC |
| `docs/adr/0011-official-markets-staged-publication.md` | Markets staged publication |
| `docs/adr/0012-official-crew-lifecycle-assistant-eval.md` | Crew lifecycle + Assistant eval loop |
| `docs/adr/0014-monthly-subscriptions-expiring-credit-buckets.md` | 月訂方案、到期 bucket、allocation 與 Wallet projection |
| `docs/procedures/official-crew-launch-standard.md` | Official Crew Launch Standard |
| `docs/agents/official-crew-dev-checklist.md` | Agent Crew session checklist |
| `docs/btai_work_credit_pricing_and_worker_rates.md` | Credit 定價（過渡；衝突以 ADR-0008 為準） |
| `docs/btai_work_base_worker_catalog_and_credit_standard.md` | Worker 目錄（過渡） |
| `docs/btai_work_tech_stack_architecture.md` | 完整架構 v2（MVP 以 CONTEXT + ADR 為準） |
| `docs/btai_work_business_plan_v1.1.md` | 商業計劃 |
