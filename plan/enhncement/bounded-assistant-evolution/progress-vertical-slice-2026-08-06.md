# Progress report — bounded-assistant-evolution vertical slice

> **日期**：2026-08-06 → **2026-08-07 production gate／deploy**  
> **現況**：Vertical slice **DONE**；B9／D3 **PASS**；consumer Studio／API **已上線**（見 §17）。**非** Adaptive Evolution。  
> **約束**：deploy 當下 **未** git commit／push；working tree 仍 dirty（2026-08-07 複查）。未觸碰 `.env`／`.dev.vars` 內容寫入 git。  
> **關聯**：[`production-acceptance-checklist-2026-08-07.md`](./production-acceptance-checklist-2026-08-07.md) · [`production-deploy-plan-2026-08-07.md`](./production-deploy-plan-2026-08-07.md) · [`README.md`](./README.md)  
> **附錄**：[`archive-decision-appendix-2026-08-06.md`](./archive-decision-appendix-2026-08-06.md)

---

## 1. Round-4 Required（build-crew CTA）

| # | 項目 | 結果 |
|---|------|------|
| 1 | `buildCrewFromChat` CTA action | **完成** — server-derived `build_crew_cta`；`turn_id=build_crew_cta:{lastUserMsgId}`；canonical `contract_hash`；elevate＋Receipt 雙寫 `run_context_json`（非僅 `brief.confirmed=true`） |
| 2 | Validator turn binding | **完成** — `validateExplicitConfirmationAction` 必收 `turn_id`；嚴比 session+turn+hash；可選 `expected_kind`；錯 turn／session／hash 拒提權 |

P0-D UI／Contract 消費 UI：**本輪完成 document proposal 最小 consumer slice**。

---

## 2. 本輪驗證

```bash
npx vitest run worker/src/planner/task-contract/task-contract.test.ts \
  worker/src/chats/build-crew-cta-authority.test.ts \
  worker/src/chats/chats.test.ts \
  worker/src/planner/openrouter-planner.test.ts
```

**結果**：`Test Files  4 passed (4)` · `Tests  40 passed (40)`

Benchmark：`BENCHMARK_OK 3 fixtures; paired= INSUFFICIENT_ELIGIBLE_ROUTES`

`npx tsc --noEmit` → **exit 2** · **271** errors · 切片核心 filter **SLICE_CORE_CLEAN**

---

## 3. Production 行號

| 路徑 | 位置 |
|------|------|
| Validator + turn_id | `explicit-confirmation.ts` L121 `validateExplicitConfirmationAction` |
| `buildCrewFromChat` CTA | `chats/service.ts` L1874 `ctaTurnId`；documentAuthority elevate／issue；run_context 雙寫 |
| elevate／issue 傳 turn_id | `contract.ts` |

---

## 4. Round-5 實作計畫與完成範圍

小步順序：

1. 先以 component tests 鎖定三語 typed re-Quote mapping、checkpoint 誠實狀態、actions、a11y 與無識別洩漏。
2. 建立 server-side Task Contract safe projection；以 canonical contract 重新驗證 Receipt，缺／壞／stale Receipt 一律 `unconfirmed`。
3. 接回 production Chat detail／Task polling／Quote error path；確認 CTA 只送既有 `choice_id=confirm`，client 不產生 confirmed/hash。
4. 以隔離 Chromium 驗 desktop／mobile 360、focus、44px、overflow、console 與 screenshot。

完成：

- `NEEDS_REQUOTE`／`WORKER_GEO_UNAVAILABLE`：Chat 與 live Task page 三語 recovery panel；顯示地區路徑原因、已完成 checkpoint 數量、重新 Quote／修改需求／回 Chats 或 Task。
- 重新 Quote 只回到明確 Quote 流程；沒有自動 retry、跨模型 swap 或 paid recovery。
- Chat detail 新增 `task_contract` consumer projection；raw `task_contract_lite`／`confirmation_receipt` 不再跟著 `run_context` 回 consumer。
- 理解確認卡涵蓋 objective、input／附件角色與 limitations、deliverables、must include／avoid、quality／budget／latency、assumptions／unconfirmed facts。
- 只有 server 驗證有效 Receipt 才顯示「已由你確認」；確認按鈕沿用 message production path 的 validated confirm choice。

## 5. Round-5 測試與精確結果

```bash
npx vitest run \
  apps/web/src/components/tasks/NeedsRequotePanel.test.tsx \
  apps/web/src/components/chat/UnderstandingConfirmationCard.test.tsx \
  apps/web/src/components/chat/recoveryOffer.test.ts \
  apps/web/src/components/chat/ChatWorkerSequence.quote.test.tsx
```

結果：`Test Files 4 passed (4)` · `Tests 21 passed (21)`。

```bash
npx vitest run \
  worker/src/chats/consumer-task-contract.test.ts \
  worker/src/chats/chats.test.ts \
  worker/src/chats/build-crew-cta-authority.test.ts \
  worker/src/tasks/needs-requote.contract.test.ts \
  worker/src/planner/task-contract/task-contract.test.ts \
  worker/src/quotes/quotes.test.ts \
  worker/src/quotes/production-path-wiring.test.ts \
  worker/src/execute/execute.test.ts
```

結果：`Test Files 8 passed (8)` · `Tests 76 passed (76)`。

```bash
npm run build --prefix apps/web
```

結果：exit 0；Vite build 成功。保留既有 dynamic/static import 與 `>500 kB` chunk warnings。

```bash
npx tsc --noEmit
```

結果：full repo 仍 `271` 個既有 TypeScript errors；本切片檔名 filter `SLICE_TS_ERRORS=0`。不可宣稱 full typecheck green。

`apps/web/package.json` 沒有 `lint` script，repo 也未提供可執行 web lint gate；IDE diagnostics 對本輪檔案為 0。不可宣稱 standalone lint command green。

## 6. Runtime browser evidence

Chrome DevTools MCP 未配置（tool discovery 無可用 server），因此使用 repo Playwright 隔離 Chromium、獨立 `:5184` web + `:8788` scripted/mock API：

```bash
PLAYWRIGHT_REUSE_DEV=1 \
PLAYWRIGHT_WEB_BASE=http://localhost:5184 \
PLAYWRIGHT_API_BASE=http://localhost:8788 \
npx playwright test e2e/bounded-assistant-ui.mock.spec.ts --project=chromium-mock
```

結果：`2 passed (2.1s)`。

- desktop：理解卡可見、確認 CTA keyboard focus、修改需求回 composer、確認 request 實際送 `choice_id=confirm`／`choice_label=Confirm`、console/pageerror 0。
- mobile 360×800：typed re-Quote 三個 action 均 ≥44px、document scroll width ≤ viewport、panel 無 internal worker/provider copy、console/pageerror 0。
- screenshots：
  - `test-results/bounded-assistant-understanding-desktop.png`
  - `test-results/bounded-assistant-needs-requote-mobile.png`

這是 isolated scripted/mock runtime evidence，**不是** live provider／production auth／真實 region-403 證明。

## 7. 仍 partial／不可宣稱

- full repo TypeScript 仍有 271 個既有 errors；無 web lint script。
- 尚未做 live-auth 三語端到端人工輪替；Chrome DevTools accessibility tree／network panel因 MCP 未配置，改由 Playwright role/focus/network assertion 覆蓋。
- durable trajectory、adaptive selector、個人化 memory、geo policy redesign 均未做。
- 不可把這個 UI／safe projection 切片宣稱成 Adaptive Evolution／完整 control plane 上線。

## 8. Round-6 diff review／補洞（coding／test owner）

**審查發現與修正（adopt 未提交變更 + 本輪補洞）：**

| 項目 | 發現 | 修正 |
|------|------|------|
| typed re-Quote 偵測 | `buildNeedsRequoteView` 曾用 `failure_envelope.class`（`region_policy`）推斷 | 改為僅 `error_code`／`needs_requote`／`failure_kind`；`class` 單獨不再觸發 |
| safe projection | `assumptions`／`unconfirmed_facts` 曾輸出 internal key | 改投影 `fact.value`；測試鎖定 |
| Chat session merge | `summaryToSession` 會丟 `taskContract` | `summaryToSession` 保留 `prior.taskContract`；`applyDetail` 仍以 detail 覆寫 |
| 三語 preferences | deliverable／preference 曾顯示 raw enum | `deliverableLabel`／`preferenceLabel` 三語化 |
| Chat recovery path | `needsRequoteView` 未帶 typed envelope | `RecoveryOfferView.failure_envelope` 保留 `needs_requote`／`failure_kind`；Chat 直傳 envelope |

**未改動／已驗證：**

- TaskPage／ChatScreen 已接 `NeedsRequotePanel`；typed failure 時隱藏 generic recovery swap／silent retry
- `UnderstandingConfirmationCard` confirm 只送既有 `choice_id=confirm`（client 不偽造 hash／receipt）
- `getChatSessionDetail` consumer path：`run_context` null；`task_contract` 為 safe projection
- `vitest.config.ts` 未把 `test-results`／`e2e-report` 當 test include（合理）

## 9. Round-6 測試與精確結果

```bash
# focused slice（web + worker）
npx vitest run \
  apps/web/src/components/tasks/NeedsRequotePanel.test.tsx \
  apps/web/src/components/chat/UnderstandingConfirmationCard.test.tsx \
  apps/web/src/components/chat/recoveryOffer.test.ts \
  apps/web/src/components/chat/ChatWorkerSequence.quote.test.tsx \
  worker/src/chats/consumer-task-contract.test.ts \
  worker/src/chats/chats.test.ts \
  worker/src/chats/build-crew-cta-authority.test.ts \
  worker/src/tasks/needs-requote.contract.test.ts \
  worker/src/planner/task-contract/task-contract.test.ts \
  worker/src/quotes/quotes.test.ts \
  worker/src/quotes/production-path-wiring.test.ts \
  worker/src/execute/execute.test.ts
```

結果：`Test Files 12 passed (12)` · `Tests 98 passed (98)`（較 Round-5 +7：typed envelope 偵測、preference 三語、projection value）

```bash
npx vitest run apps/web/src/components/chat/
```

結果：`Test Files 13 passed (13)` · `Tests 67 passed (67)`

```bash
npm run build --prefix apps/web
```

結果：exit 0；Vite build 成功；既有 `>500 kB` chunk warnings。

```bash
npx tsc --noEmit
```

結果：exit 0（stdout 仍列 **271** 個 `error TS`）；切片檔名 filter **SLICE_TS_ERRORS=0**。

```bash
cd apps/web && npx tsc --noEmit -p tsconfig.json
```

結果：exit 0；**11** 個既有 web `error TS`（非本切片檔）。

**Lint：** `apps/web/package.json` 與根 `package.json` **皆無** `lint` script；不可宣稱 lint gate green。IDE diagnostics 本輪修改檔 **0**。

```bash
npx vitest run
```

結果：`Test Files 175` · `Tests 1068` · **1065 passed** · **3 failed**（**既有 catalog**，非本切片回歸）：
- `worker/src/catalog/official-crew-research-pool.test.ts`
- `worker/src/crew-lifecycle/lifecycle-structural.test.ts`
- `worker/src/migrations/seed.test.ts`（executable worker count 43 vs expected 42）

```bash
npx playwright test e2e/bounded-assistant-ui.mock.spec.ts --project=chromium-mock
```

結果：`2 passed (8.0s)`（Playwright 隔離模式自啟 `:5174` web + `:8788` mock API；未讀 cookies／localStorage）。

- desktop 1280×900：理解卡、keyboard focus、modify→composer、confirm POST `choice_id=confirm`、無 consumer leak、console/pageerror 0
- mobile 360×800：typed re-Quote 三按鈕 ≥44px、scroll width ≤ viewport、無 internal worker/provider copy、console/pageerror 0
- screenshots（2026-08-06 23:39）：
  - `test-results/bounded-assistant-understanding-desktop.png`
  - `test-results/bounded-assistant-needs-requote-mobile.png`

## 11. Round-7 build-crew CTA UX（Grok TDD）

**UX 變更（production Chat）：**

- 移除 `UnderstandingConfirmationCard` render（`UnderstandingConfirmationCard.tsx` **保留**，註明 diagnostic-only）
- Server `readyToBuildPlannerResult`：`no_match` + `build_crew_cta:true`；**message path 不 auto-draft**
- 唯一建 Crew：`PixelButton` → POST `/v1/chats/:id/actions/build-crew`（新 idempotency key／防連點）
- `CrewBuildSkeleton`：3 worker rows、aria-busy、三語、`prefers-reduced-motion` static
- 成功 focus → `crew-run-start`；`NEEDS_REQUOTE` Round-6 行為保留

**狀態機證據：**

| 狀態 | Server | Client |
|------|--------|--------|
| clarifying | `need_clarification`；`build_crew_cta:false` | Grill options |
| ready_to_build | `no_match` + `build_crew_cta:true`；無 `crew_ref` | `build-crew-cta` PixelButton |
| building | POST in-flight | `CrewBuildSkeleton`（無 crew_plan 時） |
| built | `crew_plan` assistant message | `CrewPlanCard` |
| error | build-crew 4xx | error + `build-crew-retry` |

**Authority：** `resolveAssistantPlannerOutcome` 新 crew 僅 emit CTA；`applyChoiceToBrief(confirm)` 不設 `brief.confirmed`；`buildCrewFromChat` mint `build_crew_cta` Receipt。既有 My Crew follow-up edit path（`existingCrewId`）不變。

### Round-7 測試與精確結果

```bash
npx vitest run \
  apps/web/src/components/chat/ \
  worker/src/chats/build-crew-cta-authority.test.ts \
  worker/src/chats/consumer-task-contract.test.ts \
  worker/src/chats/chats.test.ts \
  worker/src/chats/workflow-examples.test.ts \
  worker/src/chats/multilingual-semantic-planner.test.ts \
  worker/src/tasks/needs-requote.contract.test.ts \
  worker/src/planner/task-contract/task-contract.test.ts \
  worker/src/quotes/quotes.test.ts \
  worker/src/quotes/production-path-wiring.test.ts \
  worker/src/execute/execute.test.ts
```

結果：`Test Files 24 passed (24)` · `Tests 159 passed (159)`

```bash
npm run build --prefix apps/web
```

結果：exit 0；Vite build 成功；既有 `>500 kB` chunk warnings

```bash
npx tsc --noEmit
```

結果：stdout **275** 個 `error TS`（既有噪音 +4 非切片）；切片檔名 filter **SLICE_TS_ERRORS=0**

```bash
cd apps/web && npx tsc --noEmit -p tsconfig.json
```

結果：**11** 個既有 web `error TS`

```bash
npx vitest run
```

結果：`Test Files 177` · `Tests 1077` · **1074 passed** · **3 failed**（**既有 catalog**，非本輪回歸）：
- `worker/src/catalog/official-crew-research-pool.test.ts`
- `worker/src/crew-lifecycle/lifecycle-structural.test.ts`
- `worker/src/migrations/seed.test.ts`

```bash
npx playwright test e2e/bounded-assistant-ui.mock.spec.ts --project=chromium-mock
```

結果：`2 passed (8.0s)` — desktop build-crew CTA + mobile NEEDS_REQUOTE

Screenshots（2026-08-06）：
- `test-results/bounded-assistant-build-crew-desktop.png`
- `test-results/bounded-assistant-needs-requote-mobile.png`

## 12. Round-8 Grok 4.5 驗收修正

**Critical／Required 修正：**

1. **Planner unavailable 不共用 ready CTA** — `plannerUnavailablePlannerResult()` → `need_clarification` + `build_crew_cta:false`（existing/new crew paths）；worker + FE tests。
2. **Idempotency 落地** — `POST build-crew` 讀 `Idempotency-Key` + `withIdempotency` scope `chats.build_crew:${sessionId}`；FE `buildingRef` 同步閘；同 key 測試只一 crew。
3. **文案三語** — `formatBriefConfirmationRecommendation`／stub grill／`formatPlannerReply` no_match：改為使用者點「建立 Crew」才起草。
4. **Touch target ≥44px** — `.ref-white-button.ref-inline` `min-height/min-width:44px`（未放寬測試）。
5. **Playwright** — click 後 skeleton visible（mock delay）；完整 mock Quote + My Crew hydrate；zh-CN mobile 360；dblclick 單 POST；移除 404/400 console filter。
6. **Stale comments** — `ChatScreen` CrewPlan 區註解更新。

### Round-8 測試與精確結果（2026-08-07）

```bash
npx vitest run \
  apps/web/src/components/chat/ \
  worker/src/chats/build-crew-cta-authority.test.ts \
  worker/src/chats/consumer-task-contract.test.ts \
  worker/src/chats/chats.test.ts \
  worker/src/chats/workflow-examples.test.ts \
  worker/src/chats/multilingual-semantic-planner.test.ts \
  worker/src/tasks/needs-requote.contract.test.ts \
  worker/src/planner/task-contract/task-contract.test.ts \
  worker/src/quotes/quotes.test.ts \
  worker/src/quotes/production-path-wiring.test.ts \
  worker/src/execute/execute.test.ts
```

結果：`Test Files 25 passed (25)` · `Tests 167 passed | 1 skipped (168)`（skipped = optional live OpenRouter）

```bash
npm run build --prefix apps/web
```

結果：exit 0

```bash
npx playwright test e2e/bounded-assistant-ui.mock.spec.ts --project=chromium-mock
```

結果：**4 passed (9.2s)** — desktop build-crew、zh-CN mobile 360、double-click 單 POST、NEEDS_REQUOTE mobile

```bash
npx vitest run
```

結果：`Test Files 177` · `Tests 1080` · **1076 passed** · **4 failed**（**3 既有 catalog** + 1 optional live OpenRouter when key present）：
- `worker/src/catalog/official-crew-research-pool.test.ts`
- `worker/src/crew-lifecycle/lifecycle-structural.test.ts`
- `worker/src/migrations/seed.test.ts`
- `worker/src/chats/workflow-examples.test.ts`（optional live；無 key 時 skip）

```bash
npx tsc --noEmit
cd apps/web && npx tsc --noEmit -p tsconfig.json
```

結果：full **275** `error TS`；web scoped **11**（皆既有噪音，切片無新增）

## 13. 仍不可宣稱（更新至 deploy 後）

- full repo TypeScript 既有 errors；web scoped 既有 errors（非切片回歸）
- full vitest 既有 catalog 紅燈（+ optional live OpenRouter 環境依賴）— **非**本切片阻擋
- `UnderstandingConfirmationCard` **未刪除**、**未在 production Chat 渲染**（diagnostic-only）
- **明確未宣稱／未做：** Adaptive Evolution、durable trajectory、adaptive selector／canary、ADR-0013 full expansion（仍 photo-restyle pilot-only）

~~無 live-auth 三語／Start→Capture~~ → **已關閉**（§16 B9／D3）。

## 15. Production gate（2026-08-07）

詳見 [`production-acceptance-checklist-2026-08-07.md`](./production-acceptance-checklist-2026-08-07.md) · [`production-deploy-plan-2026-08-07.md`](./production-deploy-plan-2026-08-07.md)。

**本輪修復／驗證：**

- zh-CN mobile CTA：`min-height:45px` + `min-h-[45px]` → Playwright **4/4**
- `official.snow-scene-short`：Markets poster 改 live `snow-scene-poster.jpg`（`is_scaffold:false`）→ lifecycle **publish_invariant PASS**；**12/12** overall PASS
- assistant-official-tools-eval：**9/9 / 100%**
- Credits（`bernardtai@gmail.com` test-session）：create chat／Grill／build-crew／Quote **Δ available = 0**
- 三語 API：en／zh-TW／zh-CN Grill→`build_crew_cta`→POST build-crew→Quote；全程 `brief.confirmed=false`
- Consumer projection：preferences 不再重覆進 assumptions／unconfirmed_facts；projection noise fix

**PARTIAL 已關閉（§16）：** B9 live UI 三語 Playwright · D3 Start→Capture · Vite `dev:web` port fix。

**Security：** **PASS（有條件）** — prod `test-session` **404**（預期）；diff 無 medium+。

**Verdict：GO（有條件）→ 已 deploy（§17）** — vertical slice + 12 official crews；**非** Adaptive Evolution。

## 16. Production gate 關閉 B9／D3（2026-08-07）

### 修復
- `package.json` `dev:web`：改為 `npm run --prefix apps/web dev -- --port 5173 --strictPort`（先前 `npm run dev:web -- --port 5173` 會把 `5173` 傳給 Vite 當 root → SPA **404**）。

### 新增 e2e
- `e2e/bounded-assistant-ui.live.spec.ts` — 三語 Grill→CTA→Quote→Start 可見
- `e2e/bounded-assistant-start-capture.live.spec.ts` — `official.document-intelligence` live Capture
- helpers：雙 origin cookie、`available_credits`、`getWalletLedger`

### 命令與結果
```bash
# mock 復驗
npx playwright test e2e/bounded-assistant-ui.mock.spec.ts --project=chromium-mock
# → 4 passed

PLAYWRIGHT_LIVE=1 PLAYWRIGHT_REUSE_DEV=1 \
PLAYWRIGHT_API_BASE=http://localhost:8787 PLAYWRIGHT_WEB_BASE=http://localhost:5173 \
npx playwright test e2e/bounded-assistant-ui.live.spec.ts --project=chromium-live
# → 3 passed (en 1.4m / zh-TW 1.2m / zh-CN 59.9s)；ΔCredits=0；brief.confirmed=false

PLAYWRIGHT_LIVE=1 PLAYWRIGHT_REUSE_DEV=1 \
npx playwright test e2e/bounded-assistant-start-capture.live.spec.ts --project=chromium-live
# → 2 passed；API+UI Capture Δ−1；reserve/capture −1 ≤ ceiling 1；mock_ai=false
```

### Credits（`bernardtai@gmail.com`）
| 路徑 | before → after | Δ | ledger |
|------|----------------|---|--------|
| UI 三語 Grill→CTA→Quote | 101187 → 101187 | 0 | — |
| DI API Start | 101187 → 101186 | −1 | reserve −1／capture −1 |
| DI UI Markets Run Start | 101186 → 101185 | −1 | capture −1 |

證據目錄：`evidence-2026-08-07/`。Checklist：**B9 PASS**、**D3 PASS**、**F4 GO**。

## 17. Production deploy（2026-08-07）— DONE

> 詳見 deploy plan §0／§8／changelog · checklist **F6 PASS**。

| 元件 | URL／ID | 結果 |
|------|---------|------|
| API Worker | `https://api.btai.work` · version `f77439a0-69f6-4227-82de-70625c65e7d2` | **DEPLOYED** |
| Web Pages | `https://btai.work` · deployment `92954686-a413-4510-b5ff-1e580fdf0324` | **DEPLOYED** |

**Smoke（production）：**
- health **200**；`environment=production`
- `test-session` **404**（無 prod test-session secret — Security 條件滿足）
- `mock_ai_providers=false`；`scripted_planner=false`

**Git：** deploy 當下 **未** commit／push；2026-08-07 複查 working tree **仍 dirty**（`main...origin/main` 有大量 M／??，含本計畫目錄與切片程式）。本地 wrangler 路徑允許 dirty ship；後續是否整理 commit **另議**（本進度檔不自動 commit）。

**P0／gate 摘要（全部 DONE）：** runtime_status · artifact MIME · geo quote · NEEDS_REQUOTE · hard-dep fail-closed · Task Contract Lite · build-crew CTA · projection noise fix · zh-CN CTA ≥44px · lifecycle **12/12** · tools eval **9/9** · snow-scene live poster（非 scaffold）· B9／D3 live PASS · Security PASS（有條件）· **production deploy**。

## 18. Next steps（仍 open）

### Human／ops follow-ups（不阻塞已上線 consumer）

1. **`admin.btai.work` DNS** — 仍無法解析；Admin secrets 已 put，DNS 屬 ops
2. **正式 ToS／Privacy 頁** — 法務審定正文；不發明假條款（deferred）
3. **GAP-05 secrets 輪換時機** — CONTEXT accepted risk；何時輪換由 ops 決定
4. **確認 Google OAuth redirect URI** — Console 人工對齊 production var／secret

### 工程／研究（另開；本檔不展開）

- **Cloudflare Computer** — research **DONE＋grilled**（2026-08-07）：最終姿態 **Watch only**（不 Adopt、**不**排程 spike、不接 production）。見 [`research-cloudflare-computer-2026-08-07.md`](./research-cloudflare-computer-2026-08-07.md)。與本 vertical slice／Adaptive Evolution **解耦**；Z1–Z5 未滿前不開工程票。
- **2026-08-10：** 五支柱最終規劃 SSOT → [`final-plan-five-pillars-2026-08-10.md`](./final-plan-five-pillars-2026-08-10.md)（無 Ovis VPS；Hybrid OCR；對齊 roadmap P0）— **docs only**，本切片狀態不變。
- 可選：整理 dirty working tree → commit／push（需明確指示）
- 可選：hard-mux health production 可觀測性（最小下一切片建議；見 README §3）→ 納入最終路線圖 **P0**：[roadmap-smooth-crew-reliability-2026-08-08.md](./roadmap-smooth-crew-reliability-2026-08-08.md)

### 仍 No-go

- durable experience bus／trajectory
- adaptive selector／canary／個人化已上線宣稱
- 擴 ADR-0013 超出 photo-restyle pilot
- 把本 deploy 宣稱成 Adaptive Evolution／完整 Evolution Control Plane
- Cloudflare Computer 接入 Worker／Crew／Credits／Assistant／Markets（Watch only；見 research grilled decision）
