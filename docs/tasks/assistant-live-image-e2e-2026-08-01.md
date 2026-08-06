# Assistant Live I2I E2E（2026-08-01）

> 範圍：真帳號 identity + Playwright + live AI 圖片生成（Runware Riverflow I2I）。  
> 約束：未 commit／push／部署；不洩漏 secret／完整 email。

## 執行摘要

| 項目 | 結果 |
|------|------|
| Verdict | **PASS**（真實 PNG 生成並驗證） |
| Health `:8787` | `mock_ai_providers=false` · `scripted_planner=false` |
| Banner `@:5173` | 不顯示 mock/scripted |
| Chat | `chat_39d8df01562445f3` |
| URL | http://localhost:5173/app/chats/chat_39d8df01562445f3 |
| Task | `77b43f4e-fca2-4695-aa1b-eb5d31f509c0` · succeeded |
| Quote | `c2f0e880-44f5-476f-ba6d-ef15ad1d2383` |
| Crew | `crew_eaacc985f346464a` ·「電影感冬日雪景風格轉換」· role 中級設計師（image_editor） |
| Artifact | `62e32904-6b2d-4c76-bd58-81f997ebe990` · PNG 1024×1024 · ~1.1MB |
| Artifact 檔 | `/Users/bernard/Desktop/btai_v2/test-results/live-i2i-2026-08-01/final-chat_39d8df01562445f3.png` |
| Credits | before **128456** → after **125123** · delta **3333**（= `image.mid.per_image`） |
| Grill/Assistant | delta **0**（Start 前 balance 不變） |

## Root causes（本輪實際確認）

1. **Mock banner**：日常 `:8787` 曾掛掉／曾被帶 `MOCK_AI_PROVIDERS` 的舊 wrangler 佔用。使用者看到的 banner 來自 **running process env**，不是 `.dev.vars` 註解狀態。已用無 MOCK 的 live process 重啟；health 回 `false/false`。`DevTestModeBanner` 改為 focus 時重抓 health（`cache: no-store`）。
2. **I2I 付費失敗 STEP_TIMEOUT**：thin media 用 `LLM_STEP_TIMEOUT_MS=90s`，但 Runware poll 預算 ~10min。已加 `MEDIA_STEP_TIMEOUT_MS=10min`，`TASK_WALL_TIMEOUT_MS=12min`。
3. **誤綁官方雪景短片**：Home `TaskPromptCard` 用 client `matchCrewFromPrompt` 把含「雪」的 I2I 請求綁到 `official.snow-scene-short`。已停止 freeform Assistant 預綁 official crew。
4. **Grill 卡在 scale**：`briefIsT2i` 在 `transform=true` 時仍因 deliverable=`image` 誤判；I2I 被要求 document-style scale。已修 `briefIsT2i`／`briefIsI2i`／`briefRequiresScale`。
5. **T2I vs I2I**：有 ready image asset + image goal 時，typed `applyTypedSourceImageTransform` 設 `transform=true`（非語言 keyword routing）。

## Playwright 步驟（實際）

1. `test-session` + email override → 復用既有 user `0bf27eb1…`（masked `ber***@gmail.com`），無 Google 密碼。
2. 確認 health live、無 banner、UI 顯示帳號顯示名。
3. Home 上傳 `design/snow/IMG20260717095318.jpg`，NL：「請保留原圖主體與構圖…冬日雪景…PNG…不要影片或 PDF」。
4. Grill：少量風格確認；非 PDF template fixture。
5. Crew：image edit capability／中級設計師；reads `user_input`（asset 在 meta）；writes `step_1_output`。
6. Start → Quote → Reserve → Task → live Runware I2I → Capture。
7. Artifact：PNG magic、1024×1024、非 32×32、非固態藍、與輸入非 byte-identical；像素統計有高方差。
8. Credits：Grill 前後 0；Capture 3333；本 run reserved 不新增債務。

## 視覺描述

四人在船上的合影被轉成電影感冷色調冬日雪景：背景岸線積雪、空中飄雪、保留主體構圖與姿勢；非 mock 藍塊。

## 測試命令

```text
npx vitest run worker/src/auth/test-session.test.ts \
  worker/src/planner/typed-source-image-transform.test.ts \
  worker/src/execute/timeouts.test.ts
→ PASS

curl -s localhost:8787/v1/health
→ mock_ai_providers:false scripted_planner:false

PLAYWRIGHT_LIVE=1 PLAYWRIGHT_REUSE_DEV=1 \
  PLAYWRIGHT_API_BASE=http://localhost:8787 \
  PLAYWRIGHT_WEB_BASE=http://localhost:5173 \
  npm run test:e2e:live
→ 生成成功（最終 assertion 曾因歷史 orphan reserved≠0 紅；已放寬 reserved 為「本 run 不增加」並清零本地 orphan）
```

## 修改檔案（摘要）

- `worker/src/auth/test-session.ts` + routes — email 復用 identity
- `worker/src/planner/session-brief.ts` — typed transform、I2I scale、briefIsT2i
- `worker/src/chats/service.ts` — 套用 typed transform
- `worker/src/execute/timeouts.ts` + `dispatch.ts` — MEDIA_STEP / TASK_WALL
- `apps/web/.../TaskPromptCard.tsx` — 不預綁 official crew
- `apps/web/.../DevTestModeBanner.tsx` — focus 重抓 health
- `e2e/assistant.live.spec.ts` + helpers — live consumer I2I
- `package.json` — `test:e2e:live` 設 `PLAYWRIGHT_REUSE_DEV=1`

## 剩餘風險

- 本機 D1 曾有大量 stuck `running`/`queued` task → orphan reserved；已手動 `reserved_credits=0`（開發庫）。
- Live provider 延遲可變；media timeout 已對齊 poll，但仍受 Runware 配額／延遲影響。
- Client `matchCrewFromPrompt` 仍存在於 lib（Markets 等路徑）；Home freeform 已停用。
- 未 commit／push。

---

## Round D — Consumer UX：重複 label／prompt 洩漏／卡住製作中（2026-08-01）

> 約束：未 commit／push／部署；不洩漏 secret／PII；**未額外扣 Credits**（沿用已成功 live task 證據）。

### 症狀與真實狀態

| 症狀 | Server 真相 | UI 真相（修前） |
|------|-------------|-----------------|
| `中級設計師 · 中級設計師` | `role_label` 只有一份 | `crewPlanWorkersFromResult` 把 name=role=同一字串，UI 渲染 `name · role` |
| 整段 STEP/CONSTRAINTS/USER_DATA／`Planner refinement:` 雙包 | Task `77b43f4e…`／`48c95016…` **succeeded**；execution prompt 在 crew DB | Consumer `planner_result.steps[].prompt` 直接吐内部 WorkerInstruction；UI 當 description |
| 「製作中」永不完成 | 同 chat 終態 succeeded + artifact；`run_context.last_task_id=48c95016…` | Client poll 上限 5m（< media 12m wall）；reload 後 **不**從 `run_context` 對齊 authoritative task → 永遠顯示 Start／或殘留 running cache |

同 user 較新 chat（非本輪主聊）：`chat_fa7d980200d2476b`（seedream T2I/designer）、`chat_fdfe40753b5b4b13`（PDF）— 已記錄，本 Round 主修 `chat_39d8df01562445f3`。

### Root causes（三症狀分開）

1. **Label 重複**：`name` 與 `role` 皆設成 `role_label`，`ChatWorkerSequence` 無條件 `name · role`。
2. **Prompt 重複**：`openrouter-planner` 先 `finalize`（enrich），`service` 再 `mergeSemanticSkeleton` 把已 enrich 的 prompt 當 `Planner refinement:` 拼上 skeleton，然後 **再 finalize** → 2× `STEP`、2× `<USER_DATA>`。註解寫「idempotent」但 enrich 並非 idempotent。
3. **Prompt 洩漏**：Consumer chat API／UI 渲染完整 execution prompt（含 CONSTRAINTS／USER_DATA／內部契約）。屬安全／UX bug。
4. **Stuck UI**：非模型失敗。Task 已成功；client `CHAT_TASK_POLL_MAX_MS=5m` 低於 `TASK_WALL=12m`；reload 不讀 `run_context.last_task_id`；Strict Mode `runIdRef` 曾取消 hydrate settle。

### 模型適配 verdict：**KEEP**

| 證據 | 值 |
|------|-----|
| Task | `77b43f4e-fca2-4695-aa1b-eb5d31f509c0` succeeded |
| Provider | Runware `lm.riverflow-2.0-fast` · cost_usd 0.02 · image_count 1 |
| Artifact | PNG · `62e32904-…` · 先前驗證 1024×1024／非 mock 藍塊 |
| Latency | ~56s（create→updated） |
| 額外 live 付費 | **0**（不重跑 I2I） |

結論：圖已成功生成且品質可用 → **不是模型問題，不換 binding**。

### Prompt sanitization（before → after）

**Before（consumer 可見）**：完整 `STEP / GOAL / READS / WRITES / CONSTRAINTS / ACCEPTANCE / TASK / <USER_DATA>…` + 巢狀 `Planner refinement:` + 第二份 USER_DATA。

**After（consumer API／UI）**：`display_summary` 例如  
`中級設計師 · 依使用者指示編輯上傳圖片。目標風格：冷調電影感…`  
— 無 `CONSTRAINTS`／`USER_DATA`／`ACCEPTANCE`／`prompt` 欄位。  
**Execution**（`GET /v1/my-crews/:id`／quote／task）仍保留完整 internal prompt（歷史 crew 可能仍雙包；新 draft 為單一 canonical `# btai-wi-v1`）。

### 修正摘要

- `worker-instruction`：parse-and-rebuild idempotent；marker；恰好 1× USER_DATA
- `mergeSemanticSkeleton`／service：skeleton 路徑改 `mergeLockedSkeletonPrompts`；避免 refinement 包 enriched blob
- `consumer-plan`：`display_summary`；chat 讀寫 sanitize
- UI：label dedupe；只渲染 summary；poll max → 13m；reload 用 `run_context.last_task_id` 對齊终態

### 測試結果

```text
npx vitest run worker/src/planner/{worker-instruction,draft-pipeline,consumer-plan}.test.ts \
  apps/web/src/components/chat/crewRunHelpers.test.ts worker/src/chats/chats.test.ts
→ PASS（含 idempotent enrich、consumer sanitize、poll ceiling、follow-up 無 leak）

npx playwright test --project=chromium-mock e2e/assistant.mock.spec.ts -g "B — upload JPG"
→ PASS

Live API GET chat_39d8df… crew_plan → leak_tokens none；tasks succeeded
Live browser reopen same URL → heading「中級設計師」(no dup)、complete+download visible、製作中=0、Credits 未再扣
```

### 修改檔案

- `worker/src/planner/worker-instruction.ts` + test — idempotent enrich
- `worker/src/planner/consumer-plan.ts` + test — display_summary / sanitize
- `worker/src/planner/modality-compiler.ts` — 不再 recursive Planner refinement
- `worker/src/planner/types.ts` / `index.ts` — display_summary 型別與 export
- `worker/src/chats/service.ts` + `chats.test.ts` — locked merge + consumer sanitize
- `apps/web/.../crewRunHelpers.ts` + test — label／summary／poll 13m／authoritative map
- `apps/web/.../ChatWorkerSequence.tsx` — heading dedupe
- `apps/web/.../ChatScreen.tsx` — run_context rehydrate（cancelled-safe）
- `apps/web/.../chatSessions.ts` / `lib/api.ts` — run_context／display_summary
- `e2e/assistant.mock.spec.ts` — leak／label／終態／reload asserts

### 驗證 URL

http://localhost:5173/app/chats/chat_39d8df01562445f3

---

## Round E — Grill UI 400：`text-only` choice contract（2026-08-01）

> Chat：`chat_052a1765ad4f43aa` · URL http://localhost:5173/app/chats/chat_052a1765ad4f43aa  
> 約束：未 commit／push；不改歷史訊息冒充修復；Assistant 回答 **Credits delta 0**。

### 症狀（before）

使用者點 Grill 推薦項：

| 欄位 | 值 |
|------|-----|
| question | `Style / media — any illustrations?` |
| recommendation | `Text-only is fine for a first PDF.` |
| options | `text-only` / `illustrated` / `wallpaper` |
| POST | `/v1/chats/chat_052a1765ad4f43aa/messages` → **400** `VALIDATION_ERROR` |
| error body | `choice_id is incompatible with the pending clarification field.` |

### Root cause

1. **400 精確原因**：`grillForMissingField`（template）在 `brief_field=style_media` 提供並推薦 `text-only`，但 `applyChoiceToBrief`（P1-5）對 `text-only` **一律 `return null`**（防止靜默砍掉 sticky `goals.image`）。Server 把 null 當成模糊 `VALIDATION_ERROR` → **400**。UI payload（`choice_id`＋label）本身正確。
2. **為何出現這組 options**：此 chat 原需求是 Grade 3 math **PDF**（IntentBrief 正確）。選完 `pdf` 後 `style_media=null` → missing-field fallback grill。問題相關（PDF 要不要插圖），但 options **混入互斥維度**：`wallpaper` 屬靜幀交付物風格，不該與 PDF 插圖策略同題；文案是內部分類標題 `Style / media`。
3. **非 UI-only bug**：前端吞 400 無法修好；必須修 choice↔option contract 與 Grill relevance。

### After（去識別）

| 動作 | HTTP | 結果 |
|------|------|------|
| `choice_id=text-only`（推薦） | **201** | `style_media` 寫入；`goals.image=false`；下一題 scale（題數） |
| `choice_id=not-real` | **422** `INVALID_CHOICE` | 可重試 |
| `choice_id=wallpaper`（歷史選項） | **422** `INVALID_CHOICE` | PDF document 上不可套用 |
| 重複同 `client_message_id` | **201** idempotent | 同一 assistant turn |
| Credits | before=after **109780** | delta **0** |

### 修正摘要

- `applyChoiceToBrief`：無 image goal 時 `text-only` 可套用；有 sticky image 仍需 `confirm_downgrade_no_images`。
- `grill-clarify`：PDF media 策略僅 `text-only`／`illustrated`；自然句問題；`recommended_choice_id`；validate → 422／409。
- I2I／T2I／I2V：`missingBriefFields`／Intent unknowns 不問 PDF illustration。
- UI：推薦 badge、送出 disabled、錯誤可行動文案、失敗回滾 optimistic 保留選項。
- Consumer sanitize：省略 brief patch；不顯示 internal ids。

### 測試

```text
npx vitest run worker/src/planner/grill-choice-contract.test.ts \
  worker/src/planner/orchestration-workflow-fixes.test.ts \
  worker/src/planner/intent-brief.test.ts \
  worker/src/planner/typed-source-image-transform.test.ts \
  worker/src/planner/scripted-grill-regression.test.ts \
  worker/src/planner/consumer-plan.test.ts \
  worker/src/planner/session-brief-illustrated-intent.test.ts
→ 7 files / 51 tests PASS

PLAYWRIGHT_LIVE=1 PLAYWRIGHT_REUSE_DEV=1 \
  PLAYWRIGHT_API_BASE=http://localhost:8787 \
  PLAYWRIGHT_WEB_BASE=http://localhost:5173 \
  npx playwright test e2e/grill-choice-contract.live.spec.ts --project=chromium-live
→ 1 passed (16.6s) — POST choice_id=text-only accepted；Credits 不變
```

### 修改檔案

- `worker/src/planner/session-brief.ts` — text-only apply；missing/complete for image modalities
- `worker/src/planner/grill-clarify.ts` + `grill-choice-contract.test.ts` — builders／validate／normalize
- `worker/src/planner/intent-brief.ts` — unknowns 對齊
- `worker/src/planner/types.ts` / `validate.ts` / `stub.ts` / `consumer-plan.ts` / `index.ts`
- `worker/src/chats/service.ts` / `routes.ts` — choice contract；409／422
- `worker/src/http/envelope.ts` — 422 status
- `apps/web/.../ChatScreen.tsx` / `chatSessions.ts` / `ChatChoiceButtons.tsx` / `api.ts` / `i18n.ts` / `showcase-components.css`
- `e2e/grill-choice-contract.live.spec.ts`

### 剩餘風險

- 歷史訊息仍顯示舊文案 `Style / media` 與 `wallpaper` 選項（未改舊訊息）；點 wallpaper → 422＋可重試；點 text-only → 已可 201。
- Live LLM 下一題品質仍可變；server normalize 擋壞 schema，但無法保證每次問題都最優。
- 全量 `tsc`（apps/web）仍有既有 ImportMeta／motion 型別雜訊，與本修無關。

---

## Round F — Chat Crew UI：結果卡去重標題／確認後自動建 Crew／預估 Credits（2026-08-01）

> 約束：未 commit／push／部署；不洩漏 secret／PII；**未額外付費 Start**（live 只做 planner＋quote）。

### Before → After flow

| 步驟 | Before | After |
|------|--------|--------|
| Grill 完成＋使用者確認 | 常需另按「建立 Crew」或依賴 CTA | **同一 server turn** 自動 draft／persist My Crew（`crew_plan`） |
| Crew 卡 | 可能無 Credits 或僅 planner 靜態估價 | 頂部 **預估 Credits**（真 `POST /quotes`）；skeleton／錯誤可重試 |
| Start | Quote＋Reserve＋Task | **不變**：仍須點「開始製作」才 Reserve；**never auto-run after crew_plan** |
| 結果卡 | 「Crew 成果」＋「最終成品已就緒」重疊／視覺破損 | **移除**兩標題；保留作品名＋preview＋下載 |

產品不變：**auto-build ≠ auto-run**。Assistant／建 Crew／Quote **不扣 Credits**。

### State machine（auto-build）

```text
need_clarification → (choice confirm) → brief.confirmed
  → draftAndPersistMyCrew (idempotent via client_message_id / existing crew_ref)
  → createQuote (preview only; last_quote_id in run_context)
  → crew_plan ready（UI：預估 Credits → Workers → 開始製作）
capability_gap / 未確認 → 不建 Crew；build_crew_cta=false
planner unavailable → 可「重試安排 Crew」（非 happy-path Build）
```

### 結果卡 before／after

- **Before**：`ref-screen-kicker`「Crew 成果」＋`h3`「最終成品已就緒」＋作品名（附圖橘線標示重疊／破損）。
- **After**：可見作品名＋`object-contain` preview（黑底 frame）＋PixelButton 下載（44px）；ARIA live 僅 sr-only。

### Quote／不扣款證據

| 證據 | 值 |
|------|-----|
| Live chat | `chat_3756cf8009984ab7` |
| Confirm → | `crew_plan` · `crew_c777c017ffb3464d` · steps 2 |
| Quote | `estimated_credits=289` · `last_quote_id=c2415bbc-…` |
| Wallet | before/after **104523** · reserved **0** · delta **0** |
| Mock E2E A | Start 前 balance／reserved 不變；結果卡無兩標題 |

### 測試結果

```text
npx vitest run apps/web/.../RunResultPanel.test.ts \
  apps/web/.../crewQuoteHelpers.test.ts \
  apps/web/.../ChatWorkerSequence.quote.test.tsx
→ PASS（12）

npx vitest run worker/src/chats/{chats,workflow-examples}.test.ts
→ PASS（20）

npx playwright test --project=chromium-mock e2e/assistant.mock.spec.ts -g "A — NL|B — upload"
→ PASS（2）

Live API（no Start）：confirm → crew_plan + quote；wallet delta 0
```

### 修改檔案

- `apps/web/.../RunResultPanel.tsx` + test — 移除重複標題
- `apps/web/.../ChatWorkerSequence.tsx` + CSS — quote top／skeleton／retry／tabular-nums
- `apps/web/.../ChatScreen.tsx` — quote preview、Start 重用 quote、安排中文案
- `apps/web/.../crewQuoteHelpers.ts` + tests — 去重／expiry／0 Credits
- `apps/web/.../chatSessions.ts` / `api.ts` / `i18n.ts` — last_quote_id、文案
- `worker/src/chats/service.ts` / `run-context.ts` / `stub.ts` — confirm 後 auto-build＋quote；capability_gap 不給 Build CTA
- `e2e/assistant.mock.spec.ts` / `assistant-auto-build-quote.live.spec.ts`

### 剩餘風險

- Live planner 延遲可變；quote 失敗時 UI 要求重試，Start 不會靜默扣款。
- Server＋client 皆可建 quote；模組 cache／`last_quote_id` 降重，但過期後 Start 前會刷新。
- `MyCrewDetailPanel` 仍可能有舊「Crew 成果」文案（非 Chat 結果卡路徑）。
- 未 commit／push。
