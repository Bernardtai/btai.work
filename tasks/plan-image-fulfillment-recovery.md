# Plan: Image fulfillment recovery（人機協作 · HITL）

> **日期**：2026-07-31（修訂：取消靜默 auto-chain）  
> **對齊**：`CONTEXT.md`、`plan/worker-catalog.json`、Assistant Grill pills UX  
> **產品鎖定**：**不得**在用戶未同意時自動串 crop／outpaint／付費 re-T2I

---

## 0. P0 產品路徑（唯一主路徑）

### Case A — 有結果但未達需求（錯尺寸／比例／不完整）

1. **不要**標 complete／不要直接給下載當「完成」  
2. **不要**靜默自動接 crop／outpaint  
3. **在 Chat 回覆**：說明缺什麼，並用 Grill 風格 pills 問：「要不要再加一步 Worker 修好？」  
4. 用戶 **Yes** → 把 recovery worker **append** 進 My Crew → 更新 sequence → **回到 plan**，用戶再按 **Run**（不自動開跑）  
5. 該次 Run 成功 → 才 complete + download  

### Case B — 執行中 Worker 錯誤（403、INPUT_REQUIRED、Seedream pixel band…）

1. 錯誤要出現在 chat（**禁止**永遠「等待中」）  
2. 同樣 **問**用戶：是否允許再加 Worker／重跑修好？  
3. Yes → append（或僅重開 plan 供 Retry）→ 用戶按 Run  
4. No → 維持 failed／可編輯  

**硬規則**

- 每次失敗 **最多一個** recovery offer（除非用戶之後再主動要求）  
- **禁止**靜默付費 API loop  
- Preventive clamp（送出前校正 Seedream 尺寸）仍可保留——那是防呆，不是 recovery chain  

---

## 1. Audit（現況缺口）

| 能力 | 現況 | Gap |
|------|------|-----|
| Grill `need_clarification` + `ChatChoiceButtons` | ✅ 有 | 未用於 run failure |
| Task fail → Chat | ⚠️ `settleFromTask` 設 `runError` + sequence `failed` | **無**說明文＋Yes/No pills；無 append |
| `capability_gap` / planner | Planner draft 缺口 | **不**覆蓋 execute 失敗 |
| Retry Crew 按鈕 | ✅ fail 後可再 Run 同 plan | **不**問、**不**加 recovery step |
| Auto-start fresh `crew_plan` | ✅ | Recovery 後必須 **關** auto-start |
| Silent T2I recovery（前一版） | 曾在 `runThinT2i` 自動 fit／re-submit | **移除**（違反本 plan） |
| `image_converter` PNG fit | Handler + `runtime_ready` | 保留作 **可 append** 的 fix worker |
| `image_extender` outpaint | Roster 有名、workers[] **缺實體** | **補齊** catalog + thin outpaint（供 Yes 時選用） |

---

## 2. Failure classes → offer 文案／建議 step

| Class | 建議 | Append? |
|-------|------|---------|
| Provider size reject（pixel band） | 說明尺寸被拒；Yes＝回 plan 再 Run（clamp 已生效） | 通常 **不** append；同 crew Retry |
| Wrong aspect／FULFILLMENT_UNMET | 說明比例不符；Yes＝append **圖片轉檔員**（cover + 目標比例） | ✅ `image_converter.utility.local` |
| Need extend／缺邊 | Yes＝append **影像延伸員** outpaint | ✅ `image_extender.utility.runware` |
| Content policy | 說明；**不** offer 自動修圖 | No／edit only |
| INPUT_REQUIRED／403 等 | 說明錯誤；Yes＝Retry 或依錯因 append | 視錯因 |

Max：**1 offer／failure**。

---

## 3. Workers（供「Yes → append」）

| Worker | 用途 | `runtime_ready` |
|--------|------|-----------------|
| `image_converter.utility.local` | PNG crop／fit／letterbox | ✅ 可跑才 true |
| `image_extender.utility.runware` | Runware outpaint | ✅ mock／handler 就緒才 true |
| graphic_designer（既有） | re-T2I（Retry，非靜默） | 已有 |

---

## 4. API／編排

`POST /v1/my-crews/:crewId/append-recovery`

Body: `{ reason, error_code?, error_message?, target_aspect? }`  
→ 選 worker、opaque `worker_ref`、append step、驗證 `runtime_ready`＋handoff  
→ 回傳更新後 My Crew（含 steps）

Execute：

- 保留 **preventive** Seedream clamp  
- **刪除** silent recovery loop（fit／re-T2I／outpaint 不得在同一步自動跑）  
- 可選：比例明顯不符 → `FULFILLMENT_UNMET`（失敗，不當 complete），細節帶 hint 供 offer  

Chat／UI：

- fail 或 FULFILLMENT → AI 訊息 + pills（Yes fix／No stop）  
- Yes → `append-recovery` → 更新該則 `crew_plan.steps` → `mode=plan`、**手動 Run**  
- No → 維持 failed  

---

## 5. Tests

- [ ] Size／fulfill fail → offer 出現（client helper／integration）  
- [ ] Yes → crew steps +1（image_converter 或 extender）  
- [ ] 更新後 sequence 為 plan＋Run（不 auto-start）  
- [ ] No → 保持 failed  
- [ ] `runThinT2i` **不再**在 mock size-reject 後自動第二次付費成功（除非 preventive clamp 一次送出）  
- [ ] Catalog：converter／extender `runtime_ready`  

---

## 6. 非目標

- 靜默多步付費 recovery  
- Content policy 自動繞過  
- 無限 offer／無限 append  
