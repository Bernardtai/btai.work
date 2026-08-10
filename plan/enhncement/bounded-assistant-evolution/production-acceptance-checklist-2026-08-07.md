# Production Acceptance Checklist — Bounded Assistant Vertical Slice + Official Crews

> **日期**：2026-08-07  
> **範圍門檻（本 gate）**：bounded-assistant-evolution **vertical slice**（Round-8 Approve）＋ CONTEXT MVP **12** 個官方 Crew。  
> **明確不在本 gate**：Adaptive Evolution／Phase 1–6、durable trajectory、adaptive selector／canary、擴 ADR-0013 超出 photo-restyle、發明第 13 個 official id。  
> **證據規則**：每項須有可複現命令或觀測數字；`PASS`／`FAIL`／`PARTIAL`／`N/A`。

---

## A. Gate 定義

| ID | 項目 | 驗收標準 | 結果 | 證據 |
|----|------|----------|------|------|
| A1 | CONTEXT MVP 範圍對齊 | 官方 executable=12；無超範圍功能宣稱 | **PASS** | lifecycle inventory 12；未新增 official id |
| A2 | Vertical slice 硬不變式 | hard mux fail-closed、NEEDS_REQUOTE、Assistant Δ0、Role-forward | **PASS** | focused vitest + live wallet Δ0 |
| A3 | ADR-0013 pilot-only | `DURABLE_GENERATION_CREW_IDS` 僅 photo-restyle；flag 預設 off | **PASS** | `long-media.ts` 僅 1 id；wrangler `GENERATION_ORCHESTRATOR=off` |
| A4 | 不可宣稱項 | 未宣稱 Adaptive／durable experience／個人化已上線 | **PASS** | 本文件與 README 明示 deferred |

---

## B. Vertical slice P0（UI／契約）

| ID | 項目 | 驗收標準 | 結果 | 證據 |
|----|------|----------|------|------|
| B1 | zh-CN mobile CTA ≥44px | Playwright height ≥44（360×800） | **PASS** | CSS min-height 45px；Playwright 4/4 |
| B2 | mock Playwright 全綠 | `bounded-assistant-ui.mock.spec.ts` chromium-mock | **PASS** | 4 passed；2026-08-07 復驗 **4 passed (8.6s)** |
| B3 | build-crew CTA 語意 | 不渲染 UnderstandingConfirmationCard；唯一建 Crew＝CTA→POST；planner unavailable 不 emit CTA | **PASS** | Round-8 + authority tests |
| B4 | Grill `confirmed` 邊界 | Grill／choice **不** elevate `brief.confirmed`；僅 build-crew Receipt | **PASS** | live 三語全程 `confirmed:false`；unit chats.test |
| B5 | NEEDS_REQUOTE 三語 UI | Chat＋Task panel；無 silent retry／swap | **PASS** | mock Playwright mobile + NeedsRequotePanel tests |
| B6 | Focused vitest（README） | README §4 命令全 PASS | **PASS** | 含於 26 files / 204 tests |
| B7 | Round-8 focused suites | chat + contract + quotes + execute | **PASS** | 204 passed |
| B8 | Consumer `task_contract` projection | 不洩 internal key；preferences 不重覆塞 assumptions | **PASS** | 過濾 preference keys；4 contract tests PASS |
| B9 | live-auth 三語 path | Grill→CTA→Quote→Start→result／NEEDS_REQUOTE | **PASS** | Playwright live UI 三語 **3/3**（en／zh-TW／zh-CN）：Home→Grill→CTA→crew plan Quote＋`crew-run-start` 可見；ΔCredits＝0；`brief.confirmed≠true`；`mock_ai=false`。Start→Capture 見 **D3**（最便宜 `official.document-intelligence`） |

### B4 語意說明（產品文案）

- Grill options／`choice_id=confirm`：**釐清需求**，**不**等於「已確認建 Crew」。
- 唯一建 Crew：server `build_crew_cta` → 用戶按「建立 Crew」→ POST `build-crew`（mint Receipt）。
- `brief.confirmed` **不得**被 Grill 選擇洗白為 user authority。

---

## C. Official Crews lifecycle + samples

| ID | 項目 | 驗收標準 | 結果 | 證據 |
|----|------|----------|------|------|
| C1 | Inventory 12 crews | 與 CONTEXT 一致 | **PASS** | lifecycle summary 12 executable |
| C2 | lifecycle-check | 全 crew overall PASS；零 publish_invariant FAIL | **PASS** | `ok`；FAILS `[]` |
| C3 | snow-scene publish_invariant | poster 非 scaffold；對齊 live aurora | **PASS** | poster→`snow-scene-poster.jpg`；`is_scaffold:false`；SHA 對齊 manifest |
| C4 | 其他 crew scaffold／lineage | executable poster `is_scaffold≠true` | **PASS** | provenance test 強化 poster 斷言 |
| C5 | Public reference samples | public URL 對齊真實產出 | **PASS** | snow poster/mp4 SHA = manifest；i18n 改 live 文案 |
| C6 | assistant-official-tools-eval | unpaid eval green | **PASS** | **9/9** cases；check rate **100%** |
| C7 | crew-lifecycle／ledger unit | capture≤ceiling；fail→release | **PASS** | ledger-orchestration 8/8；lifecycle-check green |

### C1 inventory（12）— 全部 PASS

`structured-pdf-studio` · `idea-to-video-concept` · `social-post-pack` · `qa-polished-brief-pack` · `brand-visual-draft` · `photo-restyle-size-pack` · `mobile-wallpaper-outpaint` · `structured-illustrated-pdf` · `research-brief` · `document-intelligence` · `short-video-mux` · `snow-scene-short`

### Snow public sample（更新）

| Asset | Path | SHA-256（前綴） |
|-------|------|-----------------|
| poster | `/crew-samples/snow-scene-poster.jpg` | `43f48e0d…`（= manifest `preview_sha256`） |
| mp4 | `/crew-samples/snow-scene-sample.mp4` | `470d3b18…`（= manifest `sample.mp4`） |

---

## D. Credits + tokens

| ID | 項目 | 驗收標準 | 結果 | 證據 |
|----|------|----------|------|------|
| D1 | Assistant／Grill／build-crew ΔCredits＝0 | test-session `bernardtai@gmail.com` | **PASS** | live UI 三語 available **101187**→**101187**（Δ0）；先前 API drive **101190**→**101190** |
| D2 | Quote ΔCredits＝0 | Quote 不扣款、不 Reserve | **PASS** | qa-brief Quote 810；reserved 仍 0；My Crew Quote est 277–287 |
| D3 | Start Task Capture | Reserve→Capture≤ceiling | **PASS** | Live（`mock_ai=false`）最便宜官方 Crew `official.document-intelligence`：API **＋** UI Markets Run；available **101187→101186→101185**（各 Δ **−1**）；ledger `reserve −1`／`capture −1` ≤ ceiling 1；task `succeeded`＋artifacts。證據：`evidence-2026-08-07/api-capture-evidence.json`、`ui-capture-evidence.json`。另 MOCK unit `official-crew-ledger-orchestration` 仍綠 |
| D4 | Failure Release | fail→Release；餘額回補 | **PASS** | 同 ledger-orchestration fail path |
| D5 | Provider tokens 觀測 | UI 不顯示 model ID／tokens | **PASS** | live responses `leak:false`；Role-forward |

\* D3 live Capture 已以 `document-intelligence`（local extract／est=1）關閉；無需付費 provider。

---

## E. Coverage（CONTEXT MVP 內）

| ID | 項目 | 驗收標準 | 結果 | 證據 |
|----|------|----------|------|------|
| E1 | Day-1 workers 閘門 | runtime_ready 可 Quote | **PASS** | Quote 201 for official + My Crew |
| E2 | 常見請求覆蓋 | 文件／圖／短片／社群／知識 | **PASS** | 12 official + assistant tools eval 9/9；未發明新 crew |
| E3 | Official tools eval | pass rate 記錄 | **PASS** | 100% checks |

---

## F. Production gate 總結

| ID | 項目 | 結果 | 說明 |
|----|------|------|------|
| F1 | Vertical slice 可上線 | **PASS** | mock UI + live UI 三語 + 契約綠；Start Capture live 見 D3 |
| F2 | Official crews 可上線 | **PASS** | lifecycle 12/12；snow scaffold 已修 |
| F3 | Credits 帳本正確 | **PASS** | unpaid 路徑 Δ0；live Capture Δ−1≤ceiling；fail→release 由 MOCK unit 覆蓋 |
| F4 | **Overall production verdict** | **GO** | vertical slice + 12 official crews 可上線；**不得**宣稱 Adaptive／ADR-0013 全量 |
| F5 | Final pre-deploy re-verify | **PASS** | lifecycle 12/12；eval 9/9；incident open=[]；focused vitest 123；Security PASS（有條件）；ADMIN_* put；無 TEST_SESSION_SECRET |
| F6 | Production deploy | **PASS** | API `f77439a0-69f6-4227-82de-70625c65e7d2`；Pages `92954686-…` → `https://btai.work`（`index-BAJuCr0Q.js`＋prod API）；health／test-session smoke OK；法務頁／admin DNS = human follow-up |

---

## 進度日誌

| 時間 | 變更 |
|------|------|
| 2026-08-07 | 建立 checklist |
| 2026-08-07 | 修 B1 CTA≥45px；C3 snow poster non-scaffold；lifecycle 12/12 PASS；Playwright 4/4；eval 9/9；live Credits Δ0；三語 Grill→CTA→Quote；projection 降噪 |
| 2026-08-07 | **關閉 B9／D3 PARTIAL**：修 `dev:web` Vite 誤傳 `5173` 當 root→SPA 404；live UI Playwright 三語 3/3；live Start→Capture DI Δ−1（API+UI）；mock UI 4/4 復驗 |
| 2026-08-07 | **Final deploy coordinator**：Security PASS（有條件）；fresh lifecycle／eval／incident／vitest；ADMIN_* secrets put；deploy plan → READY；ToS／admin DNS deferred human |
