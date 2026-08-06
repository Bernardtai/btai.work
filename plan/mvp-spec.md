# btai.work MVP 規格

> Agent-ready 現行規格。術語與範圍表以根目錄 `CONTEXT.md` 為準；架構見 `plan/architecture.md`；Providers／Credits 見 ADR-0004、**0008、0014**。

---

## Problem Statement

個人內容創作者想把素材快速變成可發佈作品：一張照片 → 雪景短影片，或文字／大綱 → 插圖 PDF；也想**自己組 Crew**（選角色 Worker、調步驟）再執行。希望在手機、瀏覽器或桌面都能簡單使用、清楚付費。現有 AI 工具分散、計價不透明、多步流程不穩定。用戶需要**極易上手**的工作室：登入 → 選官方或自訂 Crew → 輸入 → 看到進度 → 下載成品，以 **Credits** 付費，支援英文與繁簡中文。

## Solution

btai.work MVP 提供**功能型跨平台工作室**（showcase／CSS 像素 token，無 Phaser）：

1. **Web + PWA**（mobile-first、可安裝）與 **Tauri 2 桌面**（**MVP 先 macOS only**）共用同一 React build
2. Google 登入（Desktop：`btai://auth/callback`）
3. 三語系 UI：en、zh-TW、zh-CN（`Accept-Language` 偵測，fallback `en`）
4. 從 Markets／Catalog 選擇「雪景短片」、「可編輯商業提案工作室」或「靈感概念短片」；或在 **My Crews** **Edit Crew** 組步驟後執行
5. 依 Crew 上傳輸入（照片 **或** 文字貼上／可選 .md），確認 Quote 後執行
6. 輪詢任務進度，完成後預覽並下載 MP4 或 PDF
7. Wallet 以 Credits 顯示餘額（`Intl.NumberFormat` 全數）；Stripe Top-up（**USD only**）；新用戶約 2 次雪景試用額度；月訂方案採到期 bucket（ledger foundation 已納入，Checkout／Portal／UI 下一階段）

後端全在 **Cloudflare**（Workers、D1、R2、KV、Queues、Pages、DNS）。AI：**Runware + OpenRouter**（ADR-0008）。`bootstrap` + `/sync/*` 確保多裝置狀態一致；Wallet／Task 財務僅經專用 API。

> **本 sprint（開發順序）**：**①** 鎖定 Worker／Model catalog（abilities＋rate cards seed）→ **②** Backend Catalog（draft→publish）＋AdminAuth（`admin_users`）＋`/v1/admin/*` → **③** `admin.btai.work`（ADR-0009；zh-TW）→ **④** consumer OpenAPI／adapters／前端（GAP-26 契約仍必做，排在 Admin 寫入路徑就緒後或契約並行）。`apps/web` 多數頁為 **intentional UX 原型**（mock store）。**Chats／Assistant in-scope**（見 `tasks/plan-assistant-crew.md`）。

---

## User Stories

### 訪客、登入與平台

1. 作為訪客，我想在 Landing 用母語了解產品，以便決定是否試用。
2. 作為訪客，我想一鍵用 Google 登入，以便不必記額外密碼。
3. 作為新用戶，我想在首次登入後獲得約 2 次雪景短片的試用 Credits。
4. 作為已登入用戶，我想在關閉 App 後再次開啟仍保持登入。
5. 作為手機用戶，我想把 btai.work 加到主畫面（PWA），以便像 App 一樣開啟。
6. 作為桌面用戶，我想安裝 Tauri 版，以便從 Dock／工作列啟動並收到完成通知。
7. 作為用戶，我想在設定中切換 en／繁中／簡中，以便用熟悉語言操作。
8. 作為用戶，我在 Web 建立的任務，想在桌面 App 刷新後看到，以便跨裝置繼續。

### Crew 目錄、Edit Crew 與首批 Worker

9. 作為內容創作者，我想看到平台官方 Crew 列表（MVP：**雪景短片**、**可編輯商業提案工作室**（相容 ID `official.structured-pdf-studio`）、**靈感概念短片**）。
10. 作為內容創作者，我想在 Crew 卡片上看到預估 Credits 與輸出說明（MP4 或 PDF）。
11. 作為平台營運方，我想在後台 seed／管理官方 Worker（含 model binding、Credits、abilities），2 個官方 Crew 可執行，其餘 Catalog 展示能力。
11a. 作為平台營運方，我想在 **`admin.btai.work`** 以 **獨立 Admin 帳號**（username／password，非 Google）登入，管理 Users／Workers／Crew／Usage（Usage 可先空殼）；介面固定 **zh-TW**、不需手機版與語系切換；改 Catalog 採 **draft→publish**。
11b. 作為內容創作者，我想在 **My Crews** 建立／編輯 Crew（加步驟、選 Base Worker／**職級**、存檔、發布／執行）。
11c. 作為內容創作者，我在組 Crew 時只看到 **角色＋職級**（Role-forward：實習生／中級／高級等），**看不到**模型 ID 或 provider 名稱。

### 執行（雪景流程）

12. 作為內容創作者，我想上傳 1 張 JPG 或 PNG 照片。
13. 作為內容創作者，我想在上傳後看到照片預覽。
14. 作為內容創作者，我想在執行前看到 Quote（預計 Credits 與最高預留）。
15. 作為內容創作者，我想按「開始製作」後立即看到任務已建立。
16. 作為內容創作者，我想在 Credits 不足時被引導至 Wallet。

### 執行（結構化 PDF 工作室）

12b. 作為內容創作者，我想貼上文字或上傳可選 `.md` 作為輸入。
12c. 作為內容創作者，我想看到三 step 進度（文案 → 插圖 → PDF）。
12d. 作為內容創作者，我想下載完成的 PDF（鎖定現代模板、含插圖）。

### 任務進度

17. 作為內容創作者，我想看到狀態（佇列中、製作中）。
18. 作為內容創作者，我想在任務完成後在頁面內預覽影片。
19. 作為內容創作者，我想下載完成的 MP4。
20. 作為內容創作者，我想在任務失敗時看到可理解的錯誤與重試方式。
21. 作為內容創作者，我想在離開進度頁後回來仍能看到任務結果。

### Wallet 與付款

22. 作為內容創作者，我想查看可用與預留 Credits（**不看到 Token 或模型成本**）。
23. 作為內容創作者，我想透過 Stripe 一次性購買 Credits。
24. 作為內容創作者，我想在付款成功後看到餘額更新。
25. 作為內容創作者，我想查看近期 Credits 變動記錄。
25a. 作為內容創作者，我想選 Starter（USD 9.90／1,000,000）、Pro（USD 29.90／5,000,000）或 Expert（USD 99／20,000,000 Credits per month）。
25b. 作為內容創作者，我想清楚知道月訂 Credits 於 billing period 結束到期且不 rollover；Top-up Credits 永不失效並最後消耗。

### 系統與信任

26. 作為內容創作者，我想重送「開始製作」時不會被重複扣款。
27. 作為平台營運方，我想每次 AI 執行前已 Reserve 最高 Credits。
28. 作為平台營運方，我想在後台記錄 provider token／USD 用量，以便對帳（用戶不可見）。

---

## Implementation Decisions

### 產品範圍

- **MVP 可執行官方 Crew（2）**：
  1. **雪景短片** — 單 step，`animator.standard` / `video.image.standard`
  2. **結構化 PDF 工作室** — 三 step：`writer.standard` → `graphic_designer.standard` → `format_converter.utility`（見 §結構化 PDF 工作室）
- **Edit Crew（用戶可編輯 Crew）**：**MVP in-scope** — create／edit／save／select workers／run（見 §Edit Crew 與 apps/web UX）
- **首批官方 Worker seed（v0 roster）**：MVP 先定義 **9 名** Base Worker（Role-forward 人名＋職級；含 Intern Kai 實習生 0 Credits；見下表與 `plan/worker-roster.md`）
- **Crew 來源**：官方 + 用戶 My Crews；Marketplace 交易仍 Phase 5
- **UI 主路徑**：Home／Markets／Execute／Edit Crew／Tasks／Wallet（+ Login／Profile）；PWA + Tauri；**不用 Phaser**（ADR-0001、0003）
- **Chats／Assistant**：`/app/chats*` = **真 Assistant**（MVP in-scope；Home 仍 `/app`）；平台計費、不扣用戶 Credits；Planner model lock 見 `tasks/plan-assistant-crew.md`
- **平台**：Cloudflare Pages + Workers；Tauri **macOS only** MVP
- **AI**：**Runware + OpenRouter**（ADR-0008）。官方 binding：雪景 I2V／圖像 → **Runware**；PDF writer 文字 → **OpenRouter**（可 dual-bind，預設最便宜）。Canonical：`plan/worker-catalog.json` + schema
- **PWA 離線**：無 upload outbox；離線僅快取瀏覽與已同步列表
- **Sync**：無 WebSocket；bootstrap + focus refresh；**My Crews 寫入 = 專用 CRUD**（非 `/sync/mutations`）

### 首批工人（MVP Seed／v0 roster）

> 人類可讀完整名單（人名、擅長、context window、later 排除）：**`plan/worker-roster.md`**。  
> 機讀欄位：`plan/worker-catalog.json`（`v0_roster: true`）。Catalog 另有 ~20+ later 角色，**非** v0 執行依賴。  
> **計價**：過渡期仍列 `price_profile_key`／標準 Credits；權威演進為 **rate cards**（ADR-0008）。用戶只見人名／職級與 Credits，**不見** model ID。

| Worker ID | 人名 | 職級 | Model Route | Primary binding（例） | Context | Rate／Profile（過渡） | Credits（標準） | MVP 可執行 |
|-----------|------|------|-------------|----------------------|---------|----------------------|-----------------|------------|
| `animator.standard` | Ms Snow | 中級動畫師 | `video.mid` | Runware `bytedance:seedance@2.0-fast`（內部：Kimi 262K + Seedream Pro） | n/a（I2V） | `video_5s` → per-second | **210,000**／5s | ✅ 雪景 |
| `video_generator.standard` | Mr Clip | 初級動畫師 | `video.junior` | Runware `bytedance:seedance@2.0-mini` | n/a | `video_5s` | **210,000**／5s | ❌ Edit seed |
| `graphic_designer.standard` | Ms Lin | 初級設計師 | `image.junior` | Runware `bytedance:seedream@5.0-lite` | n/a | `image_generate` | **15,000**／張 | ✅ PDF step 2 |
| `image_editor.standard` | Mr Ray | 中級設計師 | `image.mid` | Runware `sourceful:riverflow-2.0@fast` | n/a | `image_edit` | **30,000**／張 | ❌ Edit seed |
| `writer.standard` | Ms Wen | 中級文員 | `text.mid` | **OpenRouter** `google/gemini-3.5-flash-lite`（鎖定，非 DeepSeek Pro） | **1,048,576** | `text_fast` → token rates | **≥500**（依用量） | ✅ PDF step 1 |
| `quality_inspector.standard` | Mr Ben | 初級質檢員 | `text.junior` | OpenRouter `deepseek/deepseek-v4-flash-0731` | **1,048,576** | `text_fast` | **≥500** | ❌ Edit／內部 |
| `voice_actor.standard` | Ms Vox | 配音員 | `speech.standard` | TBD | — | `speech_standard` | **5,200**／1K bytes | ❌ seed |
| `format_converter.utility` | Mr Bind | utility | `utility.local` | —（無 AI） | — | `utility_included` | **0** | ✅ PDF step 3 |
| `clerk.intern` | Intern Kai | **實習生**文員 | `text.intern` | OpenRouter `google/gemma-4-31b-it:free` | **262,144** | `intern_zero` | **0** | ❌ Edit seed（0 Credits） |

**路由原則**（ADR-0008）：

```
Worker（角色）→ Model Registry（logical model + rate cards + bindings）
                    ├─ Runware adapter
                    └─ OpenRouter adapter
```

- 同一 logical model 可多 binding；預設 **最快＋最便宜**；fallback = **同模型、不同 provider**（從不比 rate basis 更貴）
- Catalog Credits rate = **最貴 provider 成本 × 2**（bake-in；公式＋ceiling **已鎖**）；過渡數字 = **v0 seed**，上線前依真實成本重算 2×；較便宜 provider → 平台毛利
- **用戶不可見**模型／provider／model ID；Build 只選 **職級**；`task_steps.provider_usage_json` 保存用量／USD
- 免費模型 → **0 Credits**、產品名 **實習生**；**無** Worker 底薪

### Credits／Rate Card（Wallet 契約）

見 ADR-0004（顯示／帳本）+ ADR-0008（rate card）。摘要：

- **用戶只看 Credits**：可用、預留、預計、實際消耗、釋放
- **Rate card**：例 `30 Credits / 1,000 tokens`；可多卡（input／output）
- **計費（batch）**：依 rate-card **單位批次**計費（例 per 1k tokens）；**不**對未滿批次做 `ceil`；帳本／UI 可顯示整數 Credits
- **Quote ceiling**：`max_units × rate`（已鎖）；Capture ≤ ceiling；超則 fail closed；未用 Release
- **`USD_PER_CREDIT`**：Top-up 匯率（USD 12 → 1,000,000 Credits）
- **單位**：text=tokens；image=張；video=秒（或 segment）；audio=秒／chars
- **無**固定 Worker「底薪」加價
- **Wallet 頁**：餘額卡 + 說明 + 交易記錄；**禁止** token／模型字樣
- 流程：**Quote → Reserve → Capture → Release**（不變）

### 月訂閱／Expiring Bucket Ledger

> 權威決策：ADR-0014。本階段完成 Phase 0＋1 ledger foundation；Stripe subscription Checkout、`invoice.paid` webhook、Portal 與 React UI 下一階段接線。

- 方案：Starter USD 9.90／1,000,000；Pro USD 29.90／5,000,000；Expert USD 99／20,000,000 Credits per billing period
- 月訂 Credits 於 period end 到期、**不 rollover**
- 方案切換下期生效、**不 proration**
- `invoice.paid` 是唯一月訂 grant 事件；`grant_key`／`stripe_invoice_id` 唯一冪等
- Reserve：最早到期 bucket 優先，永不失效 Top-up 最後；跨 bucket 必須保存 allocations
- 到期只清 `available`；已 Reserve allocation 可在到期後 Capture；到期後 Release 直接 expire、不可復活
- `credit_buckets` 為權威；`wallets` 保留為 available／reserved sums projection
- `SUBSCRIPTIONS_ENABLED` 預設 `off`；off 保留既有 Top-up／Task writer，on 時先回填 `legacy_mixed` 並由 bucket engine 成為唯一 writer

### 模組與 Seam

1. **HTTP API** — `POST /tasks` 端到端（含 idempotency）
2. **Ledger module** — `reserve` / `capture` / `release`
3. **Pricing module** — `quoteForCrew`（rate card × max_units）
4. **Execution module** — Task 狀態機 + Queue publish
5. **Queue consumer** — I2V、text、image generate、PDF assembly
6. **Provider adapters（雙）** — **Runware** + **OpenRouter**（`ProviderRegistry`；via catalog bindings）
7. **PDF utility** — `format_converter`：MD + images → locked template PDF
8. **Sync module** — bootstrap snapshot + cursor pull（**不含** wallet 寫入）
9. **i18n** — 靜態 locale bundles + `studio_profiles.locale`
10. **Crew editor API**（MVP）— My Crews CRUD／steps（對齊 §Edit Crew；契約本 sprint）

### 結構化 PDF 工作室（Crew #2）

> ADR-0006。EN *Structured PDF Studio*／TW+CN *結構化 PDF 工作室*。

#### 輸入（MVP）

| 類型 | 支援 | 說明 |
|------|------|------|
| 文字貼上 | ✅ | Execute／Run 頁多行文字區 |
| `.md` 上傳 | ✅ 可選 | 單檔，UTF-8 |
| PDF／Word 上傳 | ❌ | Phase 2 |

#### Pipeline（3 TaskSteps）

```
用戶輸入（text / .md）
    │
    ▼ Step 1: writer.standard
    │  解析 → 結構化大綱 + 各節段落（Markdown Artifact）
    ▼ Step 2: graphic_designer.standard（每 section 一次或批次）
    │  簡約現代風插圖（PNG per section → R2）
    ▼ Step 3: format_converter.utility（本機 utility，無 AI）
       MD + 插圖 → 鎖定現代模板 PDF（最終 Artifact）
```

| Step | Worker | 輸入 | 輸出 Artifact | Credits（標準／步） |
|------|--------|------|---------------|---------------------|
| 1 | `writer.standard` | 用戶 text／md | `outline.md` | 依用量，text rate cards |
| 2 | `graphic_designer.standard` | 各 section 文案 | `section-{n}.png` × N | **15,000**／張 |
| 3 | `format_converter.utility` | MD + images | `output.pdf` | **0**（含於 Crew Quote） |

**Quote**：`quoteForCrew` 加總三 step ceiling；section 數 N 由 writer 產出後確定（step 2 前採預留上限 cap — GAP-03／implement）。

**模板**：單一鎖定 **簡約現代** 模板；用戶不可選主題。Prompt 見 `plan/prototype-pdf-crew.md`。

#### 雪景短片（Crew #1）

| 項目 | 規格 |
|------|------|
| 輸入 | 1 張 JPG／PNG |
| 輸出 | 5 秒雪景 MP4（**有 BGM、無 I2V 原聲**） |
| Steps | 1 AI step + post-process |
| Credits | **210,000**／次（過渡；最終以 video rate × max_seconds） |
| 測試素材 | `design/snow/` — 10 JPG + `music.mp3` |

**Pipeline**（`role_prompt` 見 `plan/prototype-snow-scene.md`）：讀圖 → 動態飄雪 → 人物／環境動態 → 靜音 → mux `music.mp3` → R2。Post-process **不另計 Credits**。

### Edit Crew 與 apps/web UX

> 來源：現行 `apps/web` 路由與頁面。標註 **prototype** = intentional UX mock；**must-ship API** = 契約後須接真後端。

#### 路由地圖（現行）

| 路由 | 頁面 | 用途 | 狀態 |
|------|------|------|------|
| `/` | Landing | 未登入介紹 | 產品頁 |
| `/login` | Login | Google OAuth | must-ship |
| `/app` | Home | Prompt／近期 Crew、入口 | must-ship 方向；prototype + bootstrap |
| `/app/chats`、`/app/chats/:id` | Chats／Assistant | 釐清 → 匹配公開 Crew → B-draft | **must-ship**（Chats API + C-hybrid；平台計費） |
| `/app/markets` | Markets | 官方／精選 Crew 目錄 | must-ship 列表 API |
| `/app/mycrews` | My Crews 列表 | 用戶 Crew 卡片 | **MVP**；專用 CRUD + bootstrap `my_crews` |
| `/app/mycrews/:id` | My Crew 詳情 | 檢視步驟、進編輯／執行 | **MVP**；專用 CRUD |
| `/app/mycrews/:id/build` | Edit／Build | 步驟編輯、**職級** palette、存檔／發布 | **MVP 核心 UX**；**Role-forward + tiers**（永不 model ID） |
| `/crews/:id` | Crew Detail | 官方或用戶 Crew 詳情 | 混用 |
| `/crews/:id/run` | Run／Execute | 上傳／貼文 → Quote → 開始製作 | must-ship |
| `/app/tasks`、`/app/tasks/:id` | Tasks | 任務列表／詳情 | must-ship + mock 混用 |
| `/wallet`、`/app/profile/credits` | Wallet／Credits | 餘額、加值 | must-ship |
| `/app/profile/*` | Profile | 編輯、設定、**訂閱**、API key、開發者、說明 | 設定／說明 must-ship 方向；訂閱方案已鎖且 ledger foundation 已納入，Checkout／Portal／UI 下一階段 |
| `/tasks/:id` | Task（legacy） | 進度輪詢 | must-ship |

#### Edit Crew 目標流程（對齊原型）

```
My Crews 列表
  → 新建（名稱／圖示／可見性）或選既有
  → Detail：步驟列表、Credits 估價 chip、執行入口
  → Build／Edit：
       Worker palette（依 category：text／2d／…）選 Base Worker
       用戶只選 **職級**（實習生／中級／高級等）— Role-forward
       調整 step 順序、role prompt
       （原型 mock model picker → **刪除／改為職級選擇**；永不暴露 model ID）
       可選逐步 test run（mock）
       Save／Publish
  → Run：與官方 Crew 相同 Quote → Reserve → Task
```

| 能力 | MVP | 備註 |
|------|-----|------|
| 建立／編輯／刪除 My Crew | ✅ | **專用 Crew CRUD**（`/v1/my-crews`＋`POST/PATCH/DELETE /v1/crews`）+ bootstrap `my_crews`（**非** `/sync/mutations`） |
| `visibility` private／public | ✅ | 預設 private；opt-in public 供 Assistant 搜尋 |
| 從 Base Worker 加 step | ✅ | 不需 Custom Worker 深度複製；step 存 opaque `worker_ref` |
| 選職級（實習生／中級／高級…） | ✅ | 不選 model／provider |
| 調 step prompt／順序 | ✅ | |
| 執行 My Crew | ✅ | 同 Task／Ledger／Quote |
| 用戶自訂 model／provider／model ID | ❌ | Role-forward + tiers |
| Marketplace 上架販售 | ❌ | Phase 5 |
| Custom Worker 從 Base 分叉改能力 | ❌ Phase 2+ | Edit Crew 先用官方 Base Worker |
| Chats／Assistant API | ✅ | 平台計費；用戶永不看 model ID |

### 資料模型（MVP 使用實體）

| 實體 | MVP 用途 |
|------|----------|
| User | Google OAuth；locale 經 `studio_profiles` |
| Session | HttpOnly cookie |
| Wallet / LedgerEntry | Credits 讀取 projection／交易記錄 |
| CreditBucket / CreditReservation / Allocation | 到期 grant、FEFO Reserve、Capture／Release 守恆（ADR-0014） |
| StripeCustomer / Subscription / SubscriptionInvoiceGrant | 月訂 Stripe identity／period／invoice grant 冪等契約 |
| Worker / WorkerVersion | 8+ 官方 Base Worker seed |
| Crew / CrewVersion / CrewStep | **官方 2** + **用戶 My Crews** |
| Quote / Task / TaskStep / TaskEvent | 執行；`provider_usage_json` |
| Asset / Artifact | 上傳與輸出 |
| Payment | Stripe Top-up |
| IdempotencyKey | 防重複扣款 |
| SyncCursor / UserPreferences | 客戶端同步 |

### API Endpoints（最小集）

| Method | Endpoint | 用途 |
|--------|----------|------|
| GET | `/v1/health` | 健康檢查 |
| GET | `/v1/auth/google/start` | Web OAuth |
| GET | `/v1/auth/google/callback` | OAuth callback |
| POST | `/auth/desktop/start` | Desktop OAuth flow |
| POST | `/auth/desktop/exchange` | Desktop 交換 session |
| GET | `/v1/auth/session` | 目前 session |
| POST | `/v1/auth/logout` | 登出 |
| GET | `/v1/bootstrap` | user、wallet、locale、flags、active tasks、catalog version、**My Crews 列表快照** |
| GET | `/v1/sync/changes?cursor=` | 增量同步（偏好等；**不含** Crew 寫入） |
| POST | `/v1/sync/mutations` | 批次 outbox（MVP：locale 等；**不含** Crew） |
| GET | `/v1/sync/status` | server revision |
| PATCH | `/v1/me/preferences` | locale 等 |
| GET | `/v1/crews` | 官方 published catalog 列表 |
| GET | `/v1/crews/{id}` | 官方 Crew 詳情 |
| GET | `/v1/my-crews` | **我的 Crew 列表**（owner-scoped） |
| GET | `/v1/my-crews/{id}` | **我的 Crew 詳情**（含 steps／opaque worker_ref） |
| POST | `/v1/my-crews` 或 `/v1/crews` | **新建 My Crew**（預設 `visibility=private`） |
| PATCH | `/v1/my-crews/{id}` 或 `/v1/crews/{id}` | **更新**名稱／步驟／visibility／狀態 |
| DELETE | `/v1/my-crews/{id}` 或 `/v1/crews/{id}` | 刪除用戶 Crew |
| GET | `/v1/workers` | 官方 Worker 列表（唯讀；Role-forward） |
| POST | `/v1/assets/upload-intents` | R2 上傳 URL |
| POST | `/v1/assets/{id}/complete` | 確認上傳 |
| POST | `/v1/quotes` | 建立 Quote |
| GET | `/v1/quotes/{id}` | 讀取 Quote |
| POST | `/v1/tasks` | Consume quote + reserve + enqueue |
| GET | `/v1/tasks/{id}` | 任務狀態 |
| GET | `/v1/tasks/{id}/events` | 輪詢增量事件 |
| GET | `/v1/wallet` | 餘額 |
| GET | `/v1/wallet/ledger` | 交易記錄 |
| POST | `/v1/billing/checkout-sessions` | Stripe Top-up |
| POST | `/v1/webhooks/stripe` | Stripe webhook |
| \* | `/v1/admin/*` | Admin：Users／Workers／model-routes／rate-cards／Crew／Usage（見 `plan/admin-panel.md`；ADR-0009） |

**本階段不實作**：**用戶** Worker CRUD（自建 Worker）、`/auth/otp/*`、Marketplace、訂閱 Checkout／Portal／invoice webhook／React UI（但月訂方案與 ledger foundation 已由 ADR-0014 納入）  
**MVP 實作（expand）**：Chats／Assistant API（平台計費；見 `tasks/plan-assistant-crew.md`）  
**MVP 實作（前期軌）**：**平台** Admin（`admin.btai.work` + `/v1/admin/*`）— 官方 Base Worker／Model／rate／abilities／官方 Crew；**非**用戶自建 Worker。

### 前端技術

| 層 | 選型 |
|----|------|
| UI | React + Vite + React Router + TanStack Query |
| 樣式 | Tailwind + `plan/design-reference.md` |
| i18n | i18next + JSON locales（en、zh-TW、zh-CN）— **僅 `apps/web`** |
| Admin | `apps/admin` → `admin.btai.work`；**zh-TW only**；桌面全螢幕；`admin_users` password auth |
| PWA | Vite PWA plugin |
| 本地狀態 | IndexedDB（`packages/sync`）；My Crews 現為 client mock → 將換 API |
| Desktop | Tauri 2 — macOS MVP |
| 部署 | `apps/web` → Cloudflare Pages；`apps/admin` → Pages（admin host）；API → Workers |

### 狀態同步（MVP）

```
App 啟動 → GET /bootstrap（含 My Crews 列表快照）
背景     → GET /sync/changes?cursor=
用戶改 locale → outbox → POST /sync/mutations
Task 進度    → TanStack Query 輪詢 GET /tasks/{id}
Wallet       → GET /wallet on focus / after payment
My Crews     → 專用 Crew CRUD API（POST/PATCH/DELETE /crews）；列表亦可 bootstrap
衝突         → server authoritative；偏好 LWW
```

### 定價與試用

- 單次雪景（5 秒）：**210,000 Credits**（過渡標價；對齊 rate card 後不變對用戶的穩定感）
- 新用戶試用：**420,000 promotional Credits**
- Checkout **`topup_1m`**：USD 12 → 1,000,000 Credits（**`USD_PER_CREDIT`**；MVP 僅 USD）

### I2V／文字路由（官方 Crew binding）

- 雪景 I2V／圖像：Primary via **Runware**（prototype：`bytedance:seedance@2.0-fast`）
- PDF writer 文字：Primary via **OpenRouter**（可 dual-bind Runware；預設最便宜）
- Env：`RUNWARE_API_KEY`、`OPENROUTER_API_KEY`
- Fallback：同 logical model 換 provider；無擅自換更貴模型

---

## Testing Decisions

- 測試 external behavior：HTTP、餘額、Task 終態、sync cursor、locale、My Crew CRUD
- 財務與狀態機優先於 UI 快照
- Provider：**mock Registry**（Runware + OpenRouter 雙 seam）；CI 不打真 API
- i18n：en + zh-TW 關鍵字串
- PWA：手動驗收 install；自動化測 manifest

### 必測情境

| 模組 | 測試 |
|------|------|
| Pricing | 雪景／PDF Quote；rate card × max_units；Capture ≤ ceiling |
| Ledger | reserve/capture/release；idempotency |
| Bucket ledger | FEFO、多 bucket、Top-up last、expiry/no rollover、到期後 Capture／Release、grant_key、Wallet invariant、legacy backfill、競態 fail closed |
| Provider | fallback 同模型換 provider；不超 rate basis |
| Sync | cursor 單調；duplicate mutation 冪等 |
| Edit Crew | create → edit steps → quote → task |
| Auth | Desktop exchange 一次性 |
| Stripe | webhook 冪等 |
| PDF pipeline | 3 step 狀態機；最終 PDF 可下載 |

### MVP 驗收標準

**技術（staging）**

- [ ] Web 完成雪景 **與** PDF 各 1 次全流程
- [ ] Web 完成 **Edit Crew**：建 Crew → 加 Worker → 存檔 → 執行 1 次
- [ ] PWA 可安裝；360px 無水平溢出
- [ ] Tauri **macOS**：登入 + 至少 1 官方 Task
- [ ] 三語系各完成至少 1 次 Quote → Task
- [ ] 跨裝置：Web 建 Task，Desktop bootstrap 後可見
- [ ] Wallet 全程無 token／model 字樣；UI 無暴露 provider 模型名
- [ ] 試用 → Top-up（USD）→ 再執行
- [ ] 帳本 100% 自動化測試通過

**產品（beta）** — 見既有下載率／轉化方向性指標。

---

## Out of Scope

- Phaser、遊戲地圖、Worker sprite
- Email OTP
- Stripe 訂閱 Checkout／Portal／invoice webhook／React UI（**僅本階段 out of scope**；方案與 ledger foundation 已納入，Profile 不再是未定義原型）
- Marketplace（交易市場）
- 指揮官 NL 建 Crew（Assistant B-draft 為平台 Planner 路徑，非用戶自選 model）
- 官方可執行 Crew 超過 2 個（My Crews 另計）
- Windows Tauri（Phase 2）
- PDF／Word 上傳輸入（文字貼上／.md 除外）
- PWA upload outbox
- WebSocket 即時 sync
- Stripe 多幣種（MVP USD only）
- 用戶自建 Custom Worker（深度分叉）— Edit Crew 用 Base Worker
- 用戶選擇模型／provider／model ID（僅 Role-forward + 職級）
- My Crews 經 `/sync/mutations` 寫入（用專用 CRUD）
- Admin Usage 完整對帳／營收報表（區面先空殼）
- 將 Admin 嵌進 `apps/web`、做 Admin 手機版、或為 Admin 做多語系（Admin **固定 zh-TW**）
- Admin Google OAuth／`users.is_admin`（Auth＝獨立 `admin_users`）
- Catalog 活改 published（不做 draft 就上線）— 已鎖定 draft→publish

---

## Further Notes

- 架構：`plan/architecture.md`
- 缺口：`plan/mvp-spec-gaps.md`
- Admin：`plan/admin-panel.md`（ADR-0009）
- ADR：`docs/adr/0003`–`0009`、`0011`–`0014`
- Catalog：`plan/worker-catalog.json`、`plan/worker-catalog.schema.md`
- OpenAPI：`plan/openapi.yaml`（對齊 ADR-0008／0009 — GAP-26／30）
- 上線前 UI：`plan/pre-production-checklist.md`
