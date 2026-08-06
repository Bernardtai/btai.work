# Assistant E2E 評估報告（2026-08-01）

> 範圍：`http://localhost:5173/app` Assistant — 自然語言＋Grill → multi-worker Crew → Quote/Task/Artifact。  
> 約束：未 commit／push；`MOCK_AI_PROVIDERS=1`（dev fail-closed）；live smoke = **BLOCKED**（mock 開啟時不可誠實宣稱 live）。

## 執行摘要

| 層級 | 結果 |
|------|------|
| Unit（test-session / I2I execute / deterministic draft / catalog） | **PASS**（focused 58+） |
| Playwright API mock（PDF / I2I / I2V + ledger） | **3/3 PASS** |
| Playwright UI mock（A–G） | **5/7 PASS**（A、B UI 輪詢失敗；同路徑 API 已 PASS） |
| Live OpenRouter/Runware | **BLOCKED**（`MOCK_AI_PROVIDERS=1`；需關 mock 重啟 API 再跑） |

## 案例結果

| ID | 案例 | UI | API mock | 備註 |
|----|------|----|----------|------|
| A | NL → 含插圖 PDF | FAIL（tasks list 404／成功文案輪詢） | **PASS** | writer→designer→assembler；PDF magic `%PDF` |
| B | JPG→風格轉換→PNG | FAIL（Run 後 UI 無「下載／成功」） | **PASS** | `image_editor` I2I；PNG；Ledger Capture **3333**（≠ step usage 3333.33） |
| C | I2V | **PASS** | **PASS** | animator + asset；MP4 `ftyp` |
| D | 多 Worker handoff 可見 | **PASS** | （含於 A） | UI 見「準備執行 · N Workers」／角色 |
| E | 錯誤／無雙扣 | **PASS**（reserved=0 基線） | 重複 Start／已消耗 Quote → 4xx | 完整「credits 不足」UI 未強測 |
| F | Assistant 對話不扣 Credits | **PASS** | **PASS** | Grill／確認前後 wallet 不變 |
| G | 無 model/provider ID 洩漏 | **PASS** | — | 正則擋 deepseek/gemini/runware/… |

## Credits 公式與實測（mock）

- Assistant 回合：**0 Credits**（平台成本；不進 Quote）。
- 執行：`Quote → Reserve(max) → Capture(rate-card × usage) / Release(on fail)`。
- Image mid：`image.mid.per_image` = **3333.33 Credits／張**（`round2` rate-card；unit=`image`）。
- Image junior T2I：`image.junior.per_image` = **4000 Credits／張**。
- Wallet／ledger 欄位皆為 **INTEGER**（`balance_credits` / `amount_credits` / `max_credits` / `reserved_credits` / `captured_credits`）。
- Rounding 路徑：
  1. rate-card bake：`roundCredits2` → **3333.33**
  2. Quote ceiling：`Math.max(1, Math.round(maxReserved))` → **3333**
  3. step usage：`creditsFromCatalogFlat` → **3333.33**（事件 payload，非 ledger）
  4. ledger Capture：`clampCatalogCaptureCredits(usage, ceiling)` = `min(ceiling, round(usage))` → **3333**
- PDF 實測（一次 illustrated mock run）：
  - 前：`available_credits = 2_000_000`，`reserved = 0`
  - Grill 後：仍 `2_000_000`（delta **0**）
  - Quote：`estimated ≈ 4281`，`max_reserved = 7443`
  - 成功後：`available = 1_995_930`（Capture ≈ **4070**），`reserved = 0`
  - Artifacts：3 個（writer md + designer png + assembler pdf）
- I2I 重測（2026-08-01 精確調查；mock API）：
  - Quote：`estimated_credits=3333`，`max_reserved_credits=3333`（INTEGER）；`line_items[0].credits=3333.33`（rate-card float）
  - Reserve ledger：`amount_credits=-3333`
  - step.succeeded usage：`credits=3333.33`（**不是** Capture）
  - Capture ledger：`amount_credits=-3333`；`task.succeeded.captured_credits=3333`
  - Wallet：`2000000 → 1996667`（delta **3333**）；`reserved=0`
  - Invariant：`actual Capture 3333 ≤ max_reserved 3333` ✓（先前報告寫 Capture 3333.33 為**表述錯誤**，誤把 usage 當 Capture；非超額扣款 bug）
- 重複消耗同一 Quote：**4xx**，balance 不再下降（無雙扣）。

## Rubric（0–5，附證據）

| 維度 | 分 | 證據 |
|------|----|------|
| 對話易用性 | **3** | 可只問＋點 Grill；stub mock 下題數合理（規模題＋確認）。UI Start 後完成態不夠清晰（A/B）。 |
| 意圖理解與回覆品質 | **3** | Role-forward、無模型術語（G PASS）。mock stub Grill 可用；live LLM 品質未測（BLOCKED）。 |
| 多 Worker 編排 | **4** | PDF 三步 handoff API 成功；D UI 可見多 Worker；reads/writes 經 server 驗證。 |
| 執行結果 | **4** | API：PDF／PNG／MP4 magic bytes 驗證。UI A/B 完成態不穩。 |
| Credits | **5** | F 對話免費；I2I Capture **3333** ≤ Quote max **3333**；無超扣／無雙扣。 |
| 錯誤處理 | **3** | Provider 失敗有訊息路徑；mock 下 planner 曾出現「暫時無法使用」（已改 stub）。UI 錯誤恢復未全測。 |
| 穩定性 | **3** | API mock 快且一致；UI Playwright 長 timeout／輪詢 fragile。 |

**總評（加權直覺）：~3.6／5** — 後端編排＋計費可交付；「只問＋回答就做完」在 UI 完成態仍有摩擦。

## 產品缺陷（嚴重度）

1. **P1 — UI Run 完成態／下載回饋不穩**：API 已 succeeded，UI 未必出現「下載／成功」（A/B FAIL）。  
2. **P2 — 無 `GET /v1/tasks` 列表**：E2E／客戶端需自管 task id；易造成輪詢死路。  
3. **P2 — Chat JSON 含未跳脫 control characters**：部分客戶端 `JSON.parse` 失敗。  
4. **P2 — `MOCK` 關閉 planner keys 時 draft 曾硬失敗**：已改 `createPlannerStub`；production 路徑未開 mock。  
5. **P3 — `creditsFromCatalogFlat` 先前忽略 `image` unit**：已修（否則 I2I Capture=1）。  

## 使用者能否「只問＋回答」？

**部分可以。** Grill→確認→看到 Crew→按「執行」可走完；但（1）完成／下載回饋不穩；（2）需手動按執行（產品設計，非自動）；（3）I2I 需確實帶上上傳資產。

### 最重要三個改進

1. Chat Run 完成後穩定展示結果／下載（綁 `output_artifact_ids`）。  
2. 上傳附件與 Crew `asset_ids` 在 Grill→Start 全程自動傳遞。  
3. 提供 tasks 列表或 chat 內嵌 task 狀態，避免只靠 UI 文案輪詢。

## 修改檔案（摘要）

- Auth：`worker/src/auth/test-session.ts`、`routes.ts`、`env.ts`、tests  
- I2I：`plan/worker-catalog.json`（runtime_ready）、`runware.ts`、`dispatch.ts`、`credits.ts`、`mock-ai.ts`、`deterministic-draft.ts`、`stub.ts`、`chats/routes.ts`、`tasks/service.ts`  
- E2E：`playwright.config.ts`、`e2e/**`、`package.json` scripts、`.dev.vars.example`  

## 命令與結果

```text
npx vitest run (focused auth/execute/draft/catalog) → PASS
npx playwright test e2e/assistant-api.mock.spec.ts → 3 passed
npx playwright test e2e/assistant.mock.spec.ts → 5 passed, 2 failed (A,B UI)
PLAYWRIGHT_LIVE=1 … assistant.live.spec.ts → skipped/BLOCKED (mock on)
```

## 未完成／下一步

1. 關 `MOCK_AI_PROVIDERS`、重啟 API，跑少量 live I2I／I2V smoke。  
2. 修 UI 完成態與 asset handoff。  
3. 補「credits 不足」穩定 UI 案例。  
4. 將 `image_editor` 寫入 CONTEXT Day-1 ready 表（已 runtime_ready）。

---

## 後續強化（2026-08-01 enhancement）

見 **`docs/tasks/assistant-crew-quality-evaluation-2026-08-01.md`** 與規格 `docs/specs/assistant-crew-quality.md`。

### Round B 補記

- 一等 `asset_ids` handoff；I2I／I2V E2E 不再寫 `asset:` 字串。  
- Playwright scripted-mock **14/14 PASS**（含 mid-fail UI／API）。  
- Live（隔離 `:8799`，MOCK off）：低成本純文字 planner **PASS**；付費 I2I Task 未跑。  
- Production readiness 維持三層；單一 smoke ≠ 全面 live-ready。

