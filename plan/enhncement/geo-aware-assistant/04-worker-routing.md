# 04 — Worker／Region 路由

> 釐清：Cloudflare Worker「跑在哪」與「用戶能否用某 AI Worker／模型」是兩件事。本檔專講 **路由與執行 seam**。

---

## 1. 名詞對齊

| 詞 | 意思 |
|----|------|
| **btai Worker** | 產品角色單元（作家／動畫師…），catalog `workers[]` |
| **Cloudflare Worker** | 本 repo 的 `worker/` 邊緣執行環境 |
| **execution_region** | 今日 health／circuit 用字串（常為 `worker-egress`）；**不是** ISO country |
| **user country** | `request.cf.country` 正規化後的服務資格訊號 |
| **binding** | logical model → 具體 provider／model id／endpoint |

---

## 2. 今天的「路由」

```text
HTTP 請求
  → Hono routes
  → Catalog resolveWorkerStep / pickPreferredBinding
  → ProviderRegistry.execute*
  → （Lane B）失敗則下一 binding；再失敗則跨模型 fallback ⚠️
```

- **無**依國家分流到不同 Cloudflare 部署的資格邏輯。  
- Smart Placement／Regional Services **未**作為 eligibility。  
- Official Crew 多走 `crewId` 專用 pipeline；My Crew 走通用 Quote／execute — **兩套 seam**。

錨點：`worker/src/execute/resolve.ts`、`dispatch.ts`、`providers/registry.ts`、`tasks/service.ts`。

---

## 3. 目標路由模型

### 3.1 請求進入

1. Middleware／helper：`location-context` 從 **`request.cf.country`** 讀取（production 不以 client 偽造的 `CF-IPCountry` header 當唯一真相；若需相容測試可雙讀但以 `cf` 為準）。  
2. 正規化 → `PolicyRequestContext { country, provenance, request_id }`。  
3. **不**寫入 `users` 永久欄位。

### 3.2 Resolver（單一深模組建議位置）

放在 **Catalog routing seam**（與 `plan/architecture.md` 一致），例如：

- `worker/src/catalog/geo-policy.ts`（編譯／判斷）  
- 呼叫點：`listPlannerWorkerContext`、My Crew validate、Quote materialize、Task **首次** provider submit  

**不要**散落在 React、OpenRouter adapter 內「猜地區」。

### 3.3 輸出

| 輸出 | 用途 |
|------|------|
| `eligible_worker_refs[]` | Planner／Edit palette（opaque） |
| `eligible_bindings_by_worker` | Quote frozen order |
| `policy_decision_id` | 短效 signed；Queue／submit gate |
| `denial_reasons`（server-only） | Admin／telemetry；consumer 只見 Role-forward gap |

### 3.4 Cloudflare 區域執行（可選、非資格）

若未來為 latency 開 Smart Placement／Regional Services：

- 可優化 Worker↔backend RTT  
- **不可**寫進 product eligibility  
- Queue／Cron **不**因 API hostname regionalized 就自動符合地區（原文 §2.1）  

---

## 4. Official vs My Crew vs Assistant

| 來源 | 今天 | 目標 |
|------|------|------|
| Official | `crewId` 硬編碼 pipeline | 逐步遷移：Quote 產出 materialized snapshot → executor **只消費 snapshot** |
| My Crew | quote resolver + generic execute | 同一 `resolveExecutablePlan()` 前半；geo allowlist 先接上 |
| Assistant draft | Planner → verify → best-effort Quote | Planner 輸入改為 geo-filtered allowlist；materialization 在 Quote 前完成 |
| Approved replan | 新 Quote（已正確） | 繼續；resolver 用**當次** country，不重放過期 decision 去「猜」 |

P0 不一定要完成 Official 全遷移；但 **未遷移的 Official** 不得宣稱「已支援 geo auto-substitution」— 只能 `visible_unavailable` 或維持 legacy 行為並在文件標明。

---

## 5. Queue／Durable 與 region

```text
首次 submit：
  decision 未過期 ∧ revision 匹配 ∧ signature OK → 允許 submit
  否則 fail closed（不呼叫 provider）

已記錄 provider job_id：
  poll / fetch / finalize 依 immutable task snapshot
  不因 TTL 過期而「再 submit 一次」
  不因 country 改變而重選模型（除非整條 Task 取消 + 新 Quote）
```

與 ADR-0013 pilot 對齊：先在 durable pilot 路徑證明，再擴。

---

## 6. 錯誤與 HTTP 語意（建議）

| 情況 | 建議行為 |
|------|----------|
| Planner 無可用 Worker | Grill／capability gap 文案；不露 model |
| My Crew step geo-blocked | `VALIDATION_ERROR` + 穩定 code（例 `WORKER_GEO_UNAVAILABLE`） |
| Quote 時政策已變 | invalidate；需重 Quote |
| Task 中 binding 全倒（同模型） | fail step；提示 retry／requote；**不**跨模型 |
| Official 整條不可用 | Markets 隱藏或 Execute 前失敗；避免半套成功扣款 |

舊計畫 `tasks/plan-worker-geo-availability.md` 的接線表（bootstrap／validate／quote／task）仍可當 P0 checklist。

---

## 7. 與「多 Worker 部署」的關係

用戶直覺「不同地點用不同 workers」在本產品應翻譯為：

1. **同一套 Cloudflare Worker 程式**  
2. **不同的 eligible Base Worker／binding 集合**（依 country + catalog）  
3. 而非「部署 N 套邊緣程式、各跑不同模型硬編碼」

除非有 data residency 合規強制 Regional Services — 那是 **維度 4**，另開合規計畫，不要跟 OpenRouter 403 混為一談。

下一檔：[`05-assistant-stability.md`](./05-assistant-stability.md)。
