# Assistant Crew 品質強化評估（2026-08-01 · Round C：chat_133edd mock/scripted 拆分）

> 對應規格：`docs/specs/assistant-crew-quality.md`  
> 約束：未 commit／push；mock E2E 與 live **分層**；舊 session 不改寫歷史資料。

## 執行摘要

真實使用者 session `chat_133edd594d2f4939` 再現兩個症狀並修好：**(1) 制式 Grill**、**(2) 藍色 PNG「成功」**。根因是單一 `MOCK_AI_PROVIDERS=1` 同時打開 scripted planner 與 mock provider；日常 dev 對話被當成 E2E fixture 路徑。

| 層級 | 結果 |
|------|------|
| 證據／reproduce（local D1 + R2 blob） | **確認**（見下方 root cause） |
| Flag matrix + selection seam + mock I2I + grill regression | **PASS**（Vitest focused） |
| Broader Vitest（planner + mock-ai + chats asset + execute + queue） | **195 PASS / 30 files** |
| Playwright scripted-mock（隔離 `:8788`/`:5174`） | **14/14 PASS** |
| Live smoke（daily `:8787`，flags off） | **PASS**（低成本 planner；未付費 Start I2I Task） |
| Live 新 chat 同意圖 Grill（`chat_6616d10de8fc4e5e`） | **PASS**：非 template PDF grill；banner 不顯示 |

## 真實案例 `chat_133edd594d2f4939`（歷史，未改寫）

| 欄位 | 實際值（去 PII） |
|------|------------------|
| User prompt | enhance uploaded image → epic rainy happy scene |
| Session `asset_ids` | 1× ready `image/jpeg`（1754×1316，~367KB） |
| Grill seq2 | **「What should we deliver?」／recommendation=PDF document**（template） |
| Brief | `deliverable=image` 後仍 `transform=false`、`input_artifacts` 空 |
| Crew | **文生圖** `graphic_designer…seedream`；step `reads=['user_input']`（未讀原圖） |
| Task | `succeeded`；`provider_usage.provider=mock` |
| Final artifact | `artifacts/t2i/…png` **104 bytes** ≡ `mockPngBytes()` 固態藍 RGB(40,120,200) 32×32 |

### Root cause（兩個症狀分開）

1. **制式 Grill**  
   `chats/routes.ts` `plannerForEnv` 在 `isMockAiProvidersEnabled` 時選 `createScriptedPlanner(MOCK_E2E_INTENT_FIXTURES)`。使用者自然語句**不匹配** exact fixture → 空 brief → `nextGrillField=deliverable` → 固定文案「What should we deliver? / PDF document」。

2. **藍色圖**  
   同上 flag 使 Task 走 mock T2I；`runThinT2i`／舊 `runThinI2i` 回傳 `mockPngBytes()`（固態藍 placeholder）並宣稱成功。本 case 選了 T2I（非 image_editor），故連原圖都沒進 step。

## Before → After

| | Before | After |
|--|--------|-------|
| Flag | `MOCK_AI_PROVIDERS` 同時控 provider mock **與** scripted planner | **拆分**：`MOCK_AI_PROVIDERS`＝provider only；`SCRIPTED_PLANNER`＝E2E fixtures |
| Daily `.dev.vars` | `MOCK_AI_PROVIDERS=1` | MOCK／SCRIPTED **註解關閉**；`:8787` health → both `false` |
| E2E | 污染日常 `:8787` | `npm run dev:e2e` / Playwright webServer → `:8788` + `:5174`；`--var MOCK_AI_PROVIDERS:1 --var SCRIPTED_PLANNER:1`；persist `.wrangler/state-e2e` |
| Mock I2I | 固態藍 104B PNG | `mockI2iTransformPng`：PNG tint+結構條／JPEG 內容衍生 canvas；**≠** legacy blue |
| UI | 無測試模式提示 | `DevTestModeBanner`（`data-testid=dev-test-mode-banner`）；health 暴露非 secret flags |
| 舊 session | — | **保留**；請用新 chat 驗證 |

## Round C disposition

| 項目 | Disposition |
|------|-------------|
| Flag 拆分 + fail-closed staging/prod | **FIXED**（`planner-env.ts` + routes seam test） |
| Mock I2I 非藍圖 | **FIXED** |
| Playwright 隔離 E2E server | **FIXED**（`playwright.config.ts` webServer） |
| Live Grill（同意圖新 session） | **PASS（窄）**：非 PDF template；LLM 依需求推薦 image deliverable |
| Live 付費 I2I Task | **未跑**（成本；誠實標記） |
| Intent 首輪即 `transform=true` + image_editor | **部分**：live 首輪已 `goals.image=true` 且非 scripted；transform／worker 選擇仍靠後續 LLM turns — 未宣稱完美 |

## Rubric（Round C）

| 維度 | Round B | Round C | 說明 |
|------|---------|---------|------|
| Intent／Grill | 4 | **5** | 日常不再誤入 scripted template；E2E 仍可顯式開 SCRIPTED |
| Artifact（mock I2I） | 5 | **5** | 非固態藍；可驗證結構 |
| Live／mock 分層 | 3 | **5** | 旗標＋port＋banner＋health |
| Multilingual live | 2 | **2** | 仍未宣稱 |

## Production readiness

| 層 | Verdict |
|----|---------|
| **contract-ready** | **YES（條件）** — flag seams + mock I2I contract |
| **narrow mock-E2E-ready** | **YES** — 14/14 on isolated ports |
| **live-ready** | **NO — 窄 PASS** — Grill／health／smoke PASS；付費 I2I Task 未跑 |

## 測試命令（本輪精確）

```text
# RED→GREEN seams
npx vitest run worker/src/planner/planner-env.test.ts \
  worker/src/planner/planner-selection-seam.test.ts \
  worker/src/planner/scripted-grill-regression.test.ts \
  worker/src/providers/mock-ai.test.ts
→ PASS

npx vitest run worker/src/planner worker/src/providers/mock-ai.test.ts \
  worker/src/chats/chats.test.ts worker/src/chats/asset-ids.handoff.test.ts \
  worker/src/execute/execute.test.ts worker/src/queue/queue.test.ts
→ 30 files / 195 tests PASS

# Daily live API (MOCK/SCRIPTED off)
curl -s localhost:8787/v1/health
→ mock_ai_providers:false scripted_planner:false

# Isolated E2E
npm run test:e2e
→ 14 passed (~22s)  # webServer :8788/:5174

PLAYWRIGHT_LIVE=1 PLAYWRIGHT_API_BASE=http://localhost:8787 \
  PLAYWRIGHT_WEB_BASE=http://localhost:5173 npm run test:e2e:live
→ 1 passed (live smoke)
```

## 尚未完成

1. Live 付費 Start I2I Task（成本）  
2. Live 首輪 Intent 強化：有 ready image asset 時更快設 `transform`／選 `image_editor`（不靠 keyword routing）  
3. 未 commit／push（依使用者要求）
