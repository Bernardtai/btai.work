# MVP Spec 缺口（僅開放項）

> 對照：`plan/mvp-spec.md`、ADR-0008／**0009／0014**、`CONTEXT.md`。  
> **已關閉／已鎖定的決策不列於此** — 見 CONTEXT 範圍表與 ADR。

---

## 已鎖定（勿再當缺口）

| 主題 | 決策 |
|------|------|
| Provider | Runware + OpenRouter；SiliconFlow 棄用 |
| Credits | Rate card；2× bake-in（公式＋ceiling **已鎖**）；實習生 = 0；**無** Worker 底薪 |
| Capture 批次 | 按 **rate-card 單位批次**計費（例 per 1k tokens）；**不** ceil 未滿批次；顯示可為整數 |
| Rate 數字 | 過渡標價 = **v0 seed**；上線前依真實成本重算 2× |
| Edit Crew | MVP in-scope；Build = **職級 only**（Role-forward）；永不 model ID |
| My Crews sync | **專用 Crew CRUD**（`/v1/my-crews`＋`POST/PATCH/DELETE /v1/crews`）+ bootstrap `my_crews`；`visibility` private／public；**非** `/sync/mutations` |
| Chats／Assistant | **MVP in-scope**（`/app/chats`）；平台計費；Planner lock 見 `tasks/plan-assistant-crew.md`；主路徑另含 Home／Markets／Execute／Edit Crew／Tasks／Wallet |
| 官方 binding | 雪景 I2V／圖像 → Runware；PDF writer 文字 → OpenRouter（dual-bind OK，預設最便宜） |
| Seed | 9 Base Worker（v0 roster，見 `plan/worker-roster.md`；含 Intern Kai）+ 2 官方可執行 Crew |
| Wallet | Quote → Reserve → Capture → Release |
| Stripe Top-up | 既有 `topup_1m` 保留；`checkout.session.completed` 只入 Top-up；refund out of scope（GAP-09 closed）。月訂另依 ADR-0014／GAP-33 接線 |
| 月訂閱 ledger | Starter USD 9.90／1M、Pro USD 29.90／5M、Expert USD 99／20M；period end 到期、不 rollover；FEFO、Top-up last；Reserve allocations；Wallet projection；`SUBSCRIPTIONS_ENABLED=off`（ADR-0014） |
| 月訂 grant／切換 | `invoice.paid` 唯一 grant 事件；`grant_key`／invoice 唯一冪等；方案切換下期生效、無 proration |
| Prototype Go | 雪景 I2V、PDF pipeline 規格／樣本已通過 |
| Tickets 01–15 | scaffold 完成；契約修訂與殺 mock 另列 |
| **Admin** | **`admin.btai.work`** 納入 MVP 前期軌（ADR-0009）；四區 Users／Workers／Crew／Usage（Usage 空殼）；**zh-TW only**／無 responsive；Auth＝**`admin_users`＋password**（bootstrap：`ADMIN_LOGIN`／`ADMIN_PASS`）；**非** `users.is_admin` |
| **Catalog 寫入** | **draft → publish**（Catalog 深模組唯一寫入；publish bump `catalog_version`）；seed JSON＝空庫 bootstrap；執行期真相＝DB published |
| **開發順序** | Catalog 規格 → Backend Catalog＋AdminAuth／Admin API → Admin UI → **再** consumer 前端完整化 |

---

## 建議實作順序（單一真相）

```
① GAP-29  Catalog／abilities／rate_cards seed 鎖定（可建 Edit Crew 的結構）
② GAP-30  Backend：D1 + Catalog module（draft→publish）+ /v1/admin/* + AdminAuth（admin_users）
③         apps/admin → admin.btai.work（薄 UI；zh-TW）
④ GAP-26  Consumer OpenAPI／contracts 對齊（含 admin 路徑文件化）
⑤ GAP-02／28／27  Adapters、Pricing、Edit Crew API
⑥         Consumer apps/web 殺 mock／主路徑
```

---

## P0 — 仍阻塞或本 sprint 必做

### GAP-29：Worker／Model catalog 結構完備（**開發起點 A**）— **partial close**

| | |
|---|---|
| **缺口（剩餘）** | ① 正式 Credits：多數 rate card 仍 `provisional`（上線前 2× 重算）；② TTS `speech.standard` unbound；③ Ms Snow 內部多步 Quote 合併（→ GAP-28）；④ DB draft→publish／Admin（→ GAP-30） |
| **本 pass 已做（2026-07-28）** | `abilities`＋`config_schema`＋`rate_cards`＋`price_profile_map` 進 JSON；v0 九名補 `base_prompt`／`search_tags`／`specialty_tags`／`role_family`／`rate_card_ids`；schema 鎖定；盤點 `plan/gap-29-catalog-seed.md`；`catalog_version`=`2026-07-28-gap29-seed` |
| **已決** | Worker＝角色；Model route＝logical model＋bindings＋rate cards＋abilities＋config_schema；用戶永不看 model ID（ADR-0008）；Catalog 深模組擁有驗證 |
| **建議下一步** | GAP-30 Backend Catalog＋AdminAuth；並行正式價重算／TTS 選模 |
| **驗收** | [x] schema＋JSON 可表達 Admin「設價／abilities／binding／config」；[x] 9 名 v0 可從 catalog 還原；[x] consumer 公開形狀仍 Role-forward；[ ] 正式非 provisional Credits；[ ] TTS bound |

**狀態**：結構 seed **可關閉為 partial**；剩餘項不阻塞開始 GAP-30（Admin 可編 provisional 價）。

### GAP-30：Admin API＋`admin.btai.work`（**開發起點 B，接在 29 後**）— **in progress**

| | |
|---|---|
| **缺口（剩餘）** | Admin UI 細編輯（rate／abilities／bindings 表單）；緊急 kill-switch published patch；consumer `listWorkers` 改讀 published JSON（仍讀正規化 seed 表）；audit 查詢 UI（→ GAP-31）；Pages 部署 `admin.btai.work` |
| **本 pass 已做（2026-07-28）** | D1 `0004_admin_catalog.sql`（`admin_users`／`admin_sessions`／`catalog_documents`／publish events）；AdminAuth（PBKDF2 hash、`ADMIN_LOGIN`／`ADMIN_PASS` bootstrap、fail closed）；Catalog 深模組 draft→publish＋seed 空庫 bootstrap（不覆蓋 published）；`/v1/admin/*`；`apps/admin` 登入＋四區殼＋Workers 列表／發布 |
| **已決** | 獨立 host；**`admin_users`＋username／password**；bootstrap **`ADMIN_LOGIN`／`ADMIN_PASS`**（hash；production 空庫缺 env → fail closed）；四區；Usage 空殼；UI **zh-TW only**；Catalog **draft→publish**；見 `plan/admin-panel.md` |
| **建議下一步** | Workers 詳情編輯表單；publish 後同步／對齊 consumer 讀徑；部署 admin Pages |
| **驗收** | [x] 非 admin session 401；[x] bootstrap 首帳；[x] draft→publish bump version（單元測試）；[ ] consumer API 讀 published JSON 且不洩漏 model ID；[ ] Users／Workers／Crew UI 完整可用 |

**狀態**：Backend AdminAuth＋Catalog＋薄 Admin UI **垂直切片可用**；細編輯與 consumer 讀徑對齊仍開。

### GAP-26：契約對齊 ADR-0008／0009（**契約；可與 30 並行起草，實作驗證在 Admin 後**）

| | |
|---|---|
| **缺口** | `plan/openapi.yaml`、platform contract 仍有過時敘事；缺 Edit Crew CRUD、rate card／batch、**admin/***、官方 binding |
| **優先** | 文件／契約與實作順序對齊：先能描述 Admin＋Catalog，再 consumer |
| **建議** | 修訂 OpenAPI（crews CRUD、bootstrap `my_crews`、quote ceiling、batch Capture、`/v1/admin/*`、Chats API **in-scope**） |
| **驗收** | [ ] 契約與 ADR-0008／0009／`mvp-spec.md` 一致；Crew CRUD＋Admin＋Chats 在契約中 |

### GAP-27：Edit Crew API + Role-forward／職級 UX — **partial（CRUD core）**

| | |
|---|---|
| **缺口（剩餘）** | Build UI 殺 mock palette／完整 Role-forward；Quote→Task E2E on user crews；public search（→ Assistant A2） |
| **本 pass** | D1 `visibility`＋`steps_json`；`/v1/my-crews` CRUD＋`POST/PATCH/DELETE /v1/crews`；bootstrap `my_crews`；web 最小 API hydrate |
| **已決** | CRUD = 專用 API + bootstrap；UI = **職級**（實習生／中級／高級等），永不 model ID |
| **驗收** | [x] 登入用戶 CRUD 自己的 Crew；他人 404；[x] visibility 預設 private；[ ] 建 Crew → Quote → Task E2E；[ ] UI 無模型／model ID |

### GAP-28：Rate card Pricing module

| | |
|---|---|
| **缺口** | Pricing 仍偏 Price Profile；未實作 `max_units × rate`、多卡、實習生 0、batch Capture |
| **已決** | 公式＋ceiling 已鎖；batch 不 ceil 未滿；過渡數字 = **v0 seed**（上線前重算 2×） |
| **建議** | `quoteForCrew`／Capture 依 ADR-0008；與 Admin 設價同一 Catalog 讀徑 |
| **驗收** | [ ] Golden tests：ceiling、batch（無 mid-batch ceil）、Capture≤ceiling、fail closed、intern=0 |

### GAP-25：Unified App Shell（production deploy）

| | |
|---|---|
| **缺口** | REQ-UI-01–02 大致完成；03–05 partial（InstallBanner、PNG icons、sync outbox、真實 Credits） |
| **建議** | 見 `plan/pre-production-checklist.md`；排在 consumer 主路徑 |
| **驗收** | [ ] REQ-UI-01–05 全 pass |

### GAP-05：Secrets 輪換（production deploy）

| | |
|---|---|
| **缺口** | 開發期接受暫不輪換；正式上線前須輪換 |
| **驗收** | [ ] `.env.example` 無真值；[ ] production secrets 已輪換 |

### GAP-02：I2V／Provider adapter 正式契約（部分）

| | |
|---|---|
| **缺口** | Prototype 已驗證 Runware Seedance；正式 dual-adapter 實作未完成 |
| **已決 binding** | 雪景 I2V／圖像 → Runware；PDF writer → OpenRouter（dual-bind OK） |
| **驗收** | [ ] Runware + OpenRouter adapters + catalog bindings 可測；雪景／PDF writer 路徑穩定 |

---

## P1 — 首批實作需要

### GAP-33：Stripe 月訂閱接線（ledger foundation 後）

| | |
|---|---|
| **已完成（Phase 0＋1）** | ADR-0014；D1 subscription／bucket／reservation／invoice grant schema；FEFO bucket engine；legacy backfill；Task／Top-up flag seam；invariant／競態測試 |
| **缺口（下一階段）** | Stripe Customer、subscription Checkout、`invoice.paid` webhook、方案下期切換、Customer Portal、Profile React UI、expiry 排程營運接線 |
| **邊界** | 不可用 `checkout.session.completed` 發月訂 Credits；不可建立第二套 Wallet writer；flag 在完整接線驗證前維持 off |
| **驗收** | [ ] invoice 重送不重複 grant；[ ] period credits 到期；[ ] 切換無 proration 且下期生效；[ ] Portal／UI；[ ] staging Stripe test clock |

| ID | 主題 |
|----|------|
| GAP-07 | 統一錯誤碼 → 前端 UX（含 i18n） |
| GAP-08 | R2 upload-intent（photo + .md） |
| GAP-10 | 前端 monorepo／Pages 部署細節（含 **admin Pages**） |
| GAP-11 | Task 狀態機與輪詢（含 multi-step 文案） |
| GAP-19 | PWA manifest 與圖示資產 |
| GAP-20 | i18n 文案基線（consumer only） |
| GAP-21 | Wallet／Credits UI 規格對齊 rate card |
| GAP-31 | Admin audit log 實作細節（draft→publish **語意已鎖**於 ADR-0009／`admin-panel.md`；此項僅落地紀錄表／查詢） |

---

## P2 — 可延後

| ID | 主題 |
|----|------|
| GAP-12 | Rate limiting |
| GAP-13 | Stuck task recovery |
| GAP-15 | Landing 示範素材 |
| GAP-22 | Tauri 自動更新 |
| GAP-24 | Windows Tauri |
| GAP-32 | Admin Usage 全站用量／購買 vs provider／營收 |

---

## Production deploy 檢查（摘要）

1. [x] GAP-29 catalog／abilities／rate_cards／config seed（**partial**；正式價＋TTS 仍開）
2. [~] GAP-30 Admin API＋admin.btai.work（垂直切片進行中）
3. [ ] GAP-26 契約修訂
4. [ ] GAP-27／28／02 Edit Crew + Pricing + adapters
5. [ ] GAP-25 UI shell
6. [ ] GAP-05 secrets 輪換
7. [ ] E2E：三語 + 雙官方 Crew + 1× Edit Crew；Admin 改價後 Quote 反映新 catalog version
8. [ ] Tauri macOS 本機登入循環驗證
9. [ ] v0 seed → 真實成本 2× 重算（上線前）

**時程假設**：一人全職 **12–16 週**（已接受）。
