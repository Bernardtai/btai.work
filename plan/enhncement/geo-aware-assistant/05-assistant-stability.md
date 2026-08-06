# 05 — Assistant 跨地區穩定服務

> 目標：用戶從不同國家進來時，**Assistant（Chats）仍能穩定完成「釐清 → 規劃 →（可選）Quote」**，不因單一模型 geo-block 而整條死掉，也不靜默做錯誤事。

---

## 1. 產品邊界（不可破）

| 規則 | 來源 |
|------|------|
| Assistant 回合 = **平台成本**，不扣用戶 Credits | `CONTEXT.md` |
| 用戶只見 Role-forward；不露 model／provider | `CONTEXT.md` |
| Planner = DeepSeek 0731 → Runware DeepSeek | `CONTEXT.md` |
| 規劃只能從 allowlist 來；不夠清楚 → Grill | `CONTEXT.md` |
| draft／My Crew **執行**仍走 Quote→Credits | `CONTEXT.md` |
| 無 silent paid recovery | `CONTEXT.md` |

Geo 方案只能 **收窄或替換 allowlist／analyzer bindings**，不能改計費主語。

---

## 2. 穩定服務定義

Assistant「穩定」=：

1. **總能回應**：provider 掛或 geo 全擋時 → 明確降級／Grill，不空白失敗、不編造已讀附件。  
2. **規劃合法**：排出的 `worker_ref` 在該國當下可執行（或在 Quote 前被替換成可執行等價角色）。  
3. **不越權**：不因 Assistant 免費路徑去呼叫 Paid Crew 的跨模型 recovery。  
4. **可觀測**：平台側看得到 analyzer／planner 成本與 gate deny；用戶 ledger 無寫入。

---

## 3. 建議架構（務實版）

```text
User message (+ optional assets)
        │
        ▼
[Location] request.cf.country → PolicyContext
        │
        ▼
[Layer A — Understanding]  （今日：弱／MIME 受限；目標：可擴）
  text path（必備）
  image / doc analyzers（有 eligible binding 才開）
  缺鏈 → text_only_degraded + Grill（明示）
        │
        ▼
[Layer B — Planner]
  allowlist = geo ∩ runtime_ready ∩ ¬circuit
  DeepSeek primary → Runware same-logical fallback
  verifyCrewPlan（既有）+ policy version check（新增）
        │
        ▼
[Materialize + optional Quote]
  resolveExecutablePlan / 既有 quote 路徑
  freeze decision + binding order
        │
        ▼
[User confirms Quote] → 付費執行（非 Assistant 帳單）
```

對應原文兩層 analyzer→Planner；**P0 可只做 Layer B 的 geo allowlist**，Layer A 維持現況並誠實 degraded。

---

## 4. 各地區失敗模式矩陣

| 情境 | 期望行為 |
|------|----------|
| Planner primary geo-blocked | 試同 logical Runware；仍失敗 → 平台錯誤／稍後再試（**不**扣 Credits；**不**改打隨意模型） |
| Allowlist 變空（該國無 runtime_ready Worker） | Grill：說明暫無可執行能力／建議稍後或換需求；不產假 crew_plan |
| 用戶要的能力只有被擋模型能做 | capability gap；建議可替代 Role（若有 replacement family）或拒絕 |
| 附件 MIME 不在 ownership 允許集 | 今天直接拒；未來有 analyzer 前仍拒或明示不支援 |
| 混附檔但只有文字 analyzer READY | `text_only_degraded`：只用文字部分規劃，並告知未理解附件 |
| Quote 後執行 403 | 同模型下一 binding；否則 fail + 建議 requote — **禁止** Lane B 跨模型 |
| unknown country（enforce） | **`asia_primary` 平台鏈**（見 `08`）；無合法 class 鏈才 degraded／unavailable — **不**用空的 global_only 當唯一出口 |
| VPN 導致 country 跳變 | 每次請求重算；舊 My Crew 可能突然不可執行 → validate／Quote 失敗並提示編輯 |

---

## 5. ACR（Assistant Capability Route Registry）— 何時需要

原文建議獨立 `assistant_capability_routes`，避免把 Assistant default 寫進 `model_routes`（以免污染 Worker rate／Quote SSOT）。

| 階段 | 建議 |
|------|------|
| P0 | **不必**建完整 ACR；Planner 路由維持 code pin + catalog DeepSeek bindings + geo filter |
| P1 | Admin 可調 Assistant planner／analyzer 的 policy refs／kill switch（輕量 config） |
| P2 | 完整 ACR：per-capability primary／replacements／budget／coverage／etag／publish |

重點：**平台預算與 Paid Crew rate card 分帳** — 即使不做 ACR UI，telemetry 也要分開。

---

## 6. 與 Grill／官方匹配的關係

- Grill 仍負責「夠不夠清楚」；geo 負責「清不清楚之後 **有沒有合法 Worker**」。  
- 官方 Crew 匹配可作加速；但若該官方 Crew 在該國無 eligible binding chain → **不可**當成功匹配。  
- `executable:true` ≠ geo-available ≠ READY（見原文 capability truth）。

---

## 7. 實作接線優先順序（Assistant 專用）

1. `listPlannerWorkerContext(…, country)` 過濾  
2. `plan-verifier` 拒絕非 allowlist／policy drift  
3. Planner provider bindings 自身 geo／health  
4. 移除執行路徑跨模型 region fallback（否則 Assistant 排出的合法 plan 仍可能被 execute 偷偷換模型）  
5. Chat UI：gap／degraded 文案（i18n en／zh-TW／zh-CN）  
6. （之後）analyzer fan-out、ACR、URL adapter  

錨點：`worker/src/chats/service.ts`、`planner/*`、`assets/ownership.ts`。

---

## 8. 驗收口語標準

> 在 TW 與某已知封鎖模型的國家（或 mock `CF` country）各跑同一句「幫我寫一頁提案」：  
> - allowlist 長度與 `worker_ref` 集合可測且穩定不同；  
> - 封鎖國不會排出僅綁定被擋模型的 Worker；  
> - 兩邊都不出現 consumer 可見的 model ID；  
> - 平台 ledger 無 Credits 異動；  
> - 執行若開始，Capture ≤ Quote ceiling，且無跨 logical model 靜默切換。

下一檔：[`06-implementation-phases.md`](./06-implementation-phases.md)。
