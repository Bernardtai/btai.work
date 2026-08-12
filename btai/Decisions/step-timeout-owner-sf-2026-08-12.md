# Decisions — STEP_TIMEOUT Retry & Owner §F (geo auto-remap vs suggest-only)

> Date: 2026-08-12 · Author: Hermes (btai-v2 production director) · Status: **✅ RATIFIED by Bernard 2026-08-12**（STEP_TIMEOUT 唔重加；Owner §F 確認為現狀，只同步 docs）
> 性質：決策 + 記錄；**無改 code / 無 deploy**（兩個都係政策/風險決策，唔係 hot patch）。

---

## 1. STEP_TIMEOUT auto-retry — 建議**唔重加**（保持 terminal + 誠實出路）

### 背景
v1.10.3 曾加「STEP_TIMEOUT 自動 retry」（in-process 重入 `runBody()`），因 collision + credit-reentry risk 已 revert（commit `0c79513`）。附件 `btai/Ops/p0-geo-enforce-stale-catalog` 記錄過 v1.10.3 worker fallback + revert 教訓。

### 研究發現（證據）
- **Credit-reentry 其實已被擋**：ledger `captureCredits`→`captureCreditsCore` 有 per-task `idempotent_replay`（`ledger/service.ts:101-119`；`UPDATE ... WHERE status='reserved'`）→ 同一個 taskId 唔會 double-capture。
- **真正風險係 artifacts/provider-spend collision**：reverted retry 係 `runBody()` **成個 crew 由頭再跑**，唔係由失敗 step 續行。若 timeout 前已有 step 成功 → retry 重跑 → **重複 provider spend + 重複 artifacts/handoff**（即使 capture 冪等）。呢個先係「collision」。
- **已有更安全嘅 fallback 覆蓋**：v1.10.3 **保留**咗 cross-provider fallback（同 logical model：OR 503 → Runware/SiliconFlow）+ 35s per-provider timeout → dispatch 層已 cover 大部分 slow/timeout-provider case。

### 判決
**唔重加 in-process whole-crew STEP_TIMEOUT retry。** 依賴：
1. cross-provider fallback（同 logical model，dispatch 層）；
2. 真係 hard timeout → task terminal → 誠實 `NEEDS_REQUOTE` / recovery offer（可用戶 retry，全新 Quote，唔撞 credit）。
若日後要 step 層 resilience，必須係**「resume at failed step + artifact-idempotent」**嘅專案（jcode + per-crew tests），**唔係** hot patch。短期唔做。

---

## 2. Owner §F (geo auto-remap vs suggest-only) — 確認為**transparent same-class auto-remap + re-quote**

### 背景
final-plan §5.2 Owner §F 未決；建議「預設 suggest＋一鍵套用（透明）」。但 code 實際已實現另一種（仲要已 production）。

### 研究發現（證據）
`quotes/service.ts:335-359`（Single Worker Quote path，enforce 下）：
- `autoRemapDeniedWorkers`（`geo/auto-remap.ts`）→ 只揀 **同 capability_class + runtime_ready + geo-eligible** 替換（rank：preferred family +100 / asia_safe +40 / asia family +20，見 `remap.ts:71-85`、`auto-remap.ts:90-109`）。
- 有替換 → **自動 re-quote**（`computeQuote(...remappedId...)`）+ `buildSingleWorkerGeoRemapNotice`（**透明 notice**）。
- 無替換 → `remaining_denied` → throw `NEEDS_REQUOTE` + `suggested_worker_refs`（user 改 crew / requote）。
- 從未 **silent cross-model**；price 會重計（notice 明示「同角色、價錢可能變」）。

### 判決
**確認為 ratified 生產行為：transparent same-class auto-remap + re-quote**（fail-closed，無 silent cross-model，有 notice，重計價）。呢個係 Option A，比 final-plan 建議嘅 suggest-only 少 friction，且符合「禁 silent wrong route」硬約束。

### 需處理嘅 doc-vs-code 分歧（**非行為問題，係文件**）
- CONTEXT.md §Worker 執行閘門 + final-plan §5.2 文案寫「Geo deny（Quote 前）可附同 class 的 suggested_worker_refs（須用戶改 Crew／requote；禁止 silent swap）」，似乎暗示 suggest-only。
- 但 code 已係「Quote 前自動 re-quote（transparent notice）」。**行為安全**（無 silent cross-model），只係 docs 未同步。
- **下次 release（jcode）時**：更新 CONTEXT.md 文案 align code（兼講「auto-remap 係 same-class + transparent + re-quote，唔係 silent cross-model」）。行為唔改。

---

## 總結
兩件事都確認**唔急改 code / 唔 deploy**：
1. **STEP_TIMEOUT**：保持 terminal + 靠 cross-provider fallback；唔重加 in-process 全 crew retry。
2. **Owner §F**：確認而家 transparent same-class auto-remap + re-quote 係 ratified；剩低只係 docs 同步（jcode 於下個 release 做）。

修訂：2026-08-12 初稿。
