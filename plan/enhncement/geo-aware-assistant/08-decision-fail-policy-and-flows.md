# 08 — 決策：Fail 政策、Unknown-geo 預設、端到端流程

> **狀態**：Owner 決策稿（**已核准實作 Phase 1**，2026-08-04）  
> **日期**：2026-08-04  
> **裁決範圍**：取代「純 fail-open vs 純 fail-closed」僵局；對齊 Asia-first、unknown 常見、能力不可互換、無 silent paid recovery  
> **取代／降級**：`tasks/plan-worker-geo-availability.md` 的 MVP fail-open；原文 mega plan 的「unknown 僅 `isGlobalOnlyEligible`」作為 **P0 唯一策略**  
> **相關**：`00-validation.md`、`02-target-scheme.md`、`04-worker-routing.md`、`05-assistant-stability.md`、ADR-0008、ADR-0015、`CONTEXT.md`

---

## 0. 一句話裁決

採 **混合主政策「Asia-default × Capability-closed」**（代碼名：`asia_default_capability_closed`）：

缺／不可信地區訊號時 **預設走亞洲安全鏈**（服務可用性）；已知地區或付費 Quote 後則 **依能力類別與 logical model 封閉**（計費與品質完整性）。**不是**純 fail-open，也**不是**純 fail-closed。

---

## 1. Fail-open vs Fail-closed（定義）

| 詞 | 定義 | 典型後果 |
|----|------|----------|
| **Fail-open** | 訊號不足時 **放行**（當 unrestricted／不擋） | 本機／Desktop／缺 header 仍可用；但可能把用戶導向之後會 region-403 的模型 |
| **Fail-closed** | 訊號不足時 **拒絕**（僅允許明確標為全域可服務的路徑） | 合規／不誤放行；但在 `all_location_guaranteed = ∅` 時，unknown 幾乎等同「什麼都不能做」 |

兩者回答的是不同問題：

- **服務可用性（serving）**：用戶能不能開始做事？  
- **計費完整性（billing integrity）**：能不能在 Quote 後靜默換能力／換價？

本產品必須 **分開回答**，不可用同一把開關同時解決。

---

## 2. 選定主政策：`asia_default_capability_closed`

### 2.1 三句定義（給 Owner／Parent）

1. **`request.cf.country` 缺漏、`XX`、VPN／Tor 等不可信訊號 → 正規化為 `unknown`，再映射到市場檔 `asia_primary`**（文件化的亞洲安全 allow profile），**不得**當成 `US`／unrestricted 全集，也 **不得**落到空的「僅 global_only」而整站拒服。  
2. **國家已知時**：雙 gate（產品 country policy ∧ provider account／egress）過濾；被擋模型在 Quote／Planner **前**剔除；fallback **只在同一 capability class**，Quote 後更只允許 **同一 logical model 的不同 binding**（ADR-0008）。  
3. **沒有合法路徑時**：明示 `capability_gap`／`visible_unavailable`／`needs_requote`；**禁止**跨能力類別靜默替換、禁止 US relay、禁止用 runtime LLM 裁決 geo 政策。

### 2.2 為何適合「Asia-first + unknown 常見」

| 約束 | 純 fail-open | 純 fail-closed（僅 global_only） | **本裁決** |
|------|--------------|----------------------------------|-----------|
| Asia 優先、可用 China-open | 可能混進 Western-only 模型 → 403 | unknown 幾乎無鏈（`all_location_guaranteed=∅`） | 預設 Asia-safe 鏈（DeepSeek／Runware 風格） |
| 不知用戶從哪來仍要能做事 | ✅ 能做事，但常做錯路 | ❌ 鎖死 Desktop／缺 CF | ✅ 用文件化預設檔做事 |
| 模型能力不可互換 | ❌ 易誘發跨模型「補洞」 | ✅ 較嚴 | ✅ Capability-closed |
| 無 silent paid recovery | 與今日 Lane B 跨模型衝突 | ✅ | ✅ Quote 後封閉 |
| MVP 體積 | 小但錯 | 大 predicate 且不可產品化空集 | 中：tier + class + 雙 gate stub |

**否決純 fail-open**：舊計畫為「本機別鎖死」而放行 unrestricted，會把 Gemini 等排進 Planner／My Crew，執行再靠 `LANE_B_REGION_FALLBACK_MODELS` 跨 logical model 補洞——與 ADR-0008 及 CONTEXT「無 silent paid recovery」衝突（見 `worker/src/execute/dispatch.ts`）。

**否決純 fail-closed（unknown → 僅 `isGlobalOnlyEligible`）**：終態稿誠實承認目前 **無** all-location 保證集合；若 P0 就 enforce，Asia 市場以外的缺 header 用戶與大量「訊號不可靠」路徑會被拒服，違反「仍須處理工作」。該 predicate 保留為 **P2+ 合規／嚴格 binding 標籤**，不是 unknown 的唯一出口。

### 2.3 Hybrid 閘門一覽（精準）

| 閘 | 層級 | 行為 |
|----|------|------|
| **A — 可用性預設** | Assistant 平台鏈、Planner allowlist、browse palette | `unknown` → `asia_primary` market tier |
| **B — 已知國過濾** | 同上 + My Crew validate | country ∈ denylist／∉ allowlist → 剔除 binding／Worker |
| **C — 能力封閉** | 全路徑 | fallback／replacement **同 capability class**；不可 chat↔vision↔image-gen↔video 靜默互換 |
| **D — Quote 後計費封閉** | Task execute／Queue 首次 submit | **僅**同 logical model 下一 binding；否則 fail／`needs_requote`（fail-closed） |
| **E — 雙 gate AND** | 呼叫 provider 前 | product country × account／egress；CF country ≠ ToS 證明 |

命名記住：**對「缺訊號」偏向 Asia-default（服務）；對「已報價／已付費路徑」偏向 fail-closed（帳本）。**

---

## 3. 訊號正規化與情境表

### 3.1 Country normalize

```text
request.cf.country
  → trim + uppercase
  → 空 / XX / 非 ISO alpha-2 / 僅 client 偽造 header → unknown + provenance
  → 可信 CF 值 → country + provenance=cf_request
```

- **權威**：server `request.cf.country`（測試可 mock）。  
- **禁止**：`Accept-Language`、locale、用戶自報國籍當 eligibility。  
- **不永久存** country profile；僅短效 decision／telemetry 必要欄位。

### 3.2 情境 → 行為

| 情境 | Market tier | Assistant | Crew browse／create | Quote 前 | Quote 後 region-403 |
|------|-------------|-----------|---------------------|----------|---------------------|
| 缺 header／本機／Desktop | `asia_primary` | Asia-safe Planner 鏈 | 顯示 asia_primary 可用 Role | 只報價 asia 檔 ∩ runtime_ready | 同 logical binding；否則 fail＋requote |
| `XX`／Tor／不可信 | 同 `unknown` → `asia_primary` | 同上 | 同上 | 同上 | 同上 |
| 已知 Asia（例 TW／HK／JP／SG／KR／MY…；以 seed allow 為準） | `asia_primary`（或子檔） | 雙 gate 後 allowlist | 正常 | 正常 | 同模型 binding |
| 已知且某模型 denylist | 該國 profile | 該模型不進 Planner／analyzer | 該 Worker 灰／隱藏 | **禁止**進 Quote | 不應發生；若發生不跨模型 |
| 已知非 Asia 且無 eligible 鏈 | 該國 profile | Grill／gap；可降級文字 | `visible_unavailable` | **禁止 Quote** | N/A |
| VPN 國家跳動 | **每請求重算** | allowlist 可能變 | 舊 My Crew 可能 validate 失敗 | 提示編輯／重 Quote | 不因 country 變而換模型重跑 |

### 3.3 Quote 前 vs Quote 後（硬界線）

| | Quote **前**（含 Assistant draft、preflight） | Quote **後**（Reserve／execute） |
|--|-----------------------------------------------|----------------------------------|
| 可否換 logical model／職級 | ✅ 若同 capability class 且有 replacement family → **重計價** | ❌ → `needs_requote` |
| 可否換 binding | ✅ | ✅ 僅 **同 logical model**、且不超 ceiling |
| Unknown | 套 `asia_primary` | 凍結 snapshot；不因後來偵測到「真國」而自動改模型 |
| 失敗 UX | Grill／gap／degraded | 明確錯誤；Release；建議 requote |

---

## 4. 最小穩健架構（MVP 形狀）

不做 2500 行 ACR／CompositionEngine 巨石。P0–P1 只建五層：

```text
[1] Market tier
      country | unknown → asia_primary | (later: other tiers)
[2] Capability class
      chat | vision_analyze | tool_local | image_gen | video | …
      ※ fallback 僅同 class
[3] Dual gate binding filter
      gateA(country, product_policy) ∧ gateB(account, egress) ∧ runtime_ready ∧ ¬circuit
[4] Default-when-unknown
      asia_primary = 文件化 Asia-safe 鏈
      （Planner: DeepSeek OpenRouter → Runware DeepSeek；Crew: 中國開放／Runware 系優先 seed）
[5] Explicit degrade
      無路徑 → capability_gap / text_only_degraded / visible_unavailable
      永不 silent paid recovery
```

### 4.1 Asia-primary profile（產品預設，非「全球保證」）

| 項目 | 內容 |
|------|------|
| 目的 | 在訊號弱或 Asia 市場時，優先選 **實務上對亞洲／China-open 友善** 的平台鏈 |
| Assistant Planner | 維持 `CONTEXT.md`：OpenRouter `deepseek/deepseek-v4-flash-0731` → Runware `deepseek:v4@flash` |
| Paid Workers | seed／policy：對已知 Western-only／region-fragile 模型掛 denylist；Asia-safe 標為 `asia_primary` 默認允許 |
| 誠實邊界 | **不是** `all_location_guaranteed`；歐美部分國家可能仍 gap → 明示不可用 |
| 維護 | **離線** Admin／catalog 分析 job 更新 matrix；**runtime 不**用 LLM 選國或改政策 |

### 4.2 「AI 分析模型」= 離線／Admin job，不是 runtime

| 允許 | 禁止 |
|------|------|
| 定期 probe／人工＋輔助模型產出 geo／capability matrix 進 Catalog draft | 每次 chat 讓 LLM 決定「這國能不能用某模型」 |
| Admin 審核後 publish → deterministic resolver 消費 | Planner 自行擴大 allowlist |
| 產出「同 capability class 的 replacement family」建議 | 自動跨 class 替換並扣 Credits |

### 4.3 與現況 code 的必接縫

| 現況 | 裁決後 |
|------|--------|
| `listPlannerWorkerContext` 無 country（`worker/src/planner/worker-context.ts`） | 傳入 PolicyContext；先 filter 再給 LLM |
| `LANE_B_REGION_FALLBACK_MODELS` 跨模型（`dispatch.ts`） | **移除**；改同模型 binding 或 requote |
| Binding 無 geo 欄位（`document-types.ts`） | P0 可 route／binding denylist；方向對齊 binding SSOT |
| Provider health keyed by execution_region | 維持；**不是** user eligibility |

---

## 5. 流程圖（一）AI Assistant Flowchat

```mermaid
flowchart TD
  A["使用者訊息進 Chats<br/>User message"] --> B["正規化地區訊號<br/>request.cf.country"]
  B --> C{"country 可信？"}
  C -->|缺 / XX / untrusted| D["tier = asia_primary<br/>provenance=unknown"]
  C -->|ISO country| E["tier = 該國 profile<br/>provenance=cf_request"]
  D --> F["Capability route<br/>文字／附件／工具需求"]
  E --> F
  F --> G{"該 class 有<br/>eligible binding？"}
  G -->|否| H["明示降級<br/>text_only_degraded / Grill / gap"]
  G -->|是| I["選平台鏈模型／binding<br/>DeepSeek → Runware 同 logical"]
  I --> J["Grill 釐清<br/>（夠清楚可 0 題）"]
  J --> K["Planner 只看<br/>geo ∩ runtime_ready allowlist"]
  K --> L{"verifyCrewPlan<br/>+ policy OK？"}
  L -->|否| H
  L -->|是| M["可選：官方匹配加速<br/>或存 My Crew draft"]
  M --> N{"使用者要執行？"}
  N -->|否| O["結束回合<br/>平台成本、不扣 Credits"]
  N -->|是| P["進入 Crew Quote 流程<br/>見圖二"]
  H --> O

  style D fill:#fff3e0
  style H fill:#fce4ec
  style O fill:#e8f5e9
```

**Assistant 在 unknown 時**：用 `asia_primary` 平台鏈繼續釐清與規劃；附件若無 eligible analyzer → **明示**只依文字，不假裝已讀。不扣用戶 Credits。

---

## 6. 流程圖（二）Worker Crew 建立／使用 Flowchat

```mermaid
flowchart TD
  A["Browse / 選官方 Crew<br/>或建立／編輯 My Crew"] --> B["讀當次 CF country<br/>正規化"]
  B --> C{"訊號"}
  C -->|unknown| D["market = asia_primary"]
  C -->|known| E["market = country profile"]
  D --> F["雙 gate 過濾<br/>Worker／binding allowlist"]
  E --> F
  F --> G{"目標 Crew／steps<br/>皆有同 class 合法鏈？"}
  G -->|否| H["visible_unavailable<br/>或 VALIDATION_ERROR<br/>WORKER_GEO_UNAVAILABLE"]
  G -->|是| I["Quote：凍結 steps、<br/>binding order、policy_decision、<br/>ceiling"]
  I --> J["Reserve Credits"]
  J --> K["Task execute<br/>首次 provider submit"]
  K --> L{"provider 結果"}
  L -->|成功| M["Capture ≤ ceiling<br/>完成"]
  L -->|同模型下一 binding 可用| N["同 logical model<br/>binding fallback"]
  N --> L
  L -->|region-403 且無同模型 binding| O["fail step<br/>Release 未用額度"]
  O --> P["提示 needs_requote<br/>禁止跨 logical／跨 class"]
  L -->|其他失敗| Q["既有錯誤路徑<br/>影像先問用戶"]
  H --> R["不進 Quote／不扣款"]
  P --> S["使用者確認新 Quote<br/>或編輯 Crew"]

  style D fill:#fff3e0
  style H fill:#fce4ec
  style O fill:#fce4ec
  style M fill:#e8f5e9
  style P fill:#fff8e1
```

**Crew／付費路徑在 unknown 時**：仍可用 `asia_primary` **報價並執行**（服務亞洲預設鏈）；一旦 Quote 凍結，之後 **fail-closed** 於 logical model——region-403 不得再走 DeepSeek／Kimi 跨模型硬編碼。

---

## 7. Assistant vs Crew（unknown 對照）

| | Assistant（平台成本） | Crew create／use（用戶 Credits） |
|--|----------------------|----------------------------------|
| Unknown 預設 | `asia_primary` Planner 鏈 | `asia_primary` eligible Workers |
| 無合法鏈 | Grill／degraded 文案；不產假 plan | 不可 Quote；palette 隱藏或錯誤碼 |
| Fallback | 同 logical（DeepSeek→Runware）；同 class 才可 preflight 替換 | Quote 前可同 class 重計價；Quote 後僅同 logical binding |
| 跨模型補洞 | **禁止** | **禁止**（移除 Lane B region 跨模型） |
| 成功標準 | 總能回應＋規劃合法或不說謊 | Capture≤ceiling；無 silent recovery |

---

## 8. 先做什麼（文件＋之後實作順序）

### Phase 0（本裁決已完成方向）

1. 本檔為 **unknown／fail 策略 SSOT**。  
2. README／`00-validation`／舊 geo 計畫頂部指向本裁決。  
3. Proposed ADR-0015 起草時寫入：`asia_default_capability_closed`、四維、雙 gate、Quote 界線。

### Phase 1（最小縱切 — 建議下一實作）

1. Country normalize + `asia_primary` tier 映射表（seed）。  
2. `listPlannerWorkerContext`／My Crew validate／Quote 共用 filter。  
3. 已知 region-blocked 模型 denylist（例 Gemini 系）。  
4. `GEO_ROUTING_MODE=shadow|enforce`。

### Phase 1b／2（完整性 — 緊接）

1. **移除** `LANE_B_REGION_FALLBACK_MODELS` 跨模型重試。  
2. Capability class 欄位（可先 enum 掛 route）。  
3. Quote snapshot 凍 binding order；403 → 同模型或 requote。

### 明確延後（P2+／另開計畫）

- 完整 ACR、CompositionEngine、Auto Router、URL adapter  
- 全 official × 國家 matrix／`all_location_guaranteed` 產品化  
- 以 `isGlobalOnlyEligible` 作為 **唯一** unknown 出口（僅適高度合規 binding）  
- 完整 gate B 自動化（P0 可用手動核准 stub）

---

## 9. 成功標準（可測）

1. Mock `country=null`／`XX`：Planner allowlist ⊆ `asia_primary` 投影，**不是**全集 unrestricted。  
2. Mock 封鎖國：denylist 模型不出現在 allowlist；Quote 拒絕含該 `worker_ref` 的 My Crew。  
3. Quote 後 mock region-403：**不**呼叫跨 logical fallback；回穩定錯誤＋requote 路徑。  
4. Assistant 回合：wallet 無 Credits 異動；用戶不可見 model ID。  
5. 無路徑時：i18n 明示 gap／degraded，不空白、不假裝成功。

---

## 10. 決策記錄

| 議題 | 決策 |
|------|------|
| 主政策名 | `asia_default_capability_closed`（Asia-default × Capability-closed） |
| Unknown | → `asia_primary`，非 fail-open unrestricted，非純 global_only fail-closed |
| VPN／Tor／XX | 視同 unknown |
| Quote 後 | fail-closed（同 logical model only） |
| 跨能力替換 | 禁止靜默；僅 Quote 前同 class＋重計價 |
| LLM 角色 | 離線／Admin 分析 catalog；runtime 零政策權 |
| 全球保證 | 承認 `all_location_guaranteed=∅`；用 Asia 預設＋明示 unavailable |
| 實作 | Phase 1 已落地（`worker/src/geo/`）；Proposed ADR-0015 |
| Owner 簽核 | YES（2026-08-04）— 開始 Phase 1 |
