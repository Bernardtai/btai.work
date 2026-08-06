# Profile Credits 頁強化計畫

> 目標頁：`/app/profile/credits`（`ProfileCreditsPage`）  
> 狀態：**計畫（未實作）** · 2026-08-03  
> 約束：showcase／`ref-*` theme；用戶文案一律 **Credits**（禁止 token／model）；Top-up = 既有 Stripe `topup_1m`

---

## 0. 預設決策（可覆寫）

| 項目 | 預設 | 理由 |
|------|------|------|
| Chart 類型 | **每日 Credits 消耗面積圖**（area；底線 + 填色） | 時間序列最直覺；mobile 可讀；實作成本低於多系列長條 |
| 預設時間範圍 | **30 天**；切換 **7 / 30** | 對齊常見 wallet analytics；ledger 預設分頁 50 筆通常夠 30 天 |
| 列表語意 | **消耗導向**：主列 = `capture`（Spent）；`reserve`／`release` 可摺疊或次要樣式 | 對齊現頁「usage」定位；Wallet 仍保留完整帳本 |
| 「run」用語 | UI 用 **Task**（CONTEXT）；勿寫 Run | 產品詞彙 |
| Top-up CTA | 頁內 **加值 Credits** → Stripe checkout；return URL 回本頁 | 對齊 `ProfileSubscriptionPage`，勿只 `navigate('/wallet')` |
| Chart 依賴 | **自製 SVG**（+ 既有 `motion` 可選） | `apps/web` 無 chart lib；避免 recharts／d3 重量 |

---

## 1. 現況摘要與缺口

### 現況 UI

- `ProfileCreditsPage`：僅列表；過濾 `capture`｜`reserve` 且 `amount_credits < 0`。
- 每列：entry type 標籤 + 本地化時間 + Credits 金額。
- Trailing CTA「加值 Credits」→ **導向 `/wallet`**，未在本頁發起 checkout。
- 無餘額摘要卡、無 chart、無 crew／Task 連結。
- Shell：`ProfileSubpageLayout` + `PixelButton`；視覺偏薄，未用 `HighContrastCard`／`ref-panel` 分區。

### 現況資料

| 層 | 現況 | 缺口 |
|----|------|------|
| D1 `ledger_entries` | 有 `reference_type`／`reference_id`／`metadata_json` | metadata 僅額度數字（reserved／actual／refund），**無 crew_id／title** |
| Task 扣款 | `reference_type='task'`，`reference_id=taskId` | 可 JOIN `tasks.source_id` → `crews.title` |
| `GET /wallet/ledger` | 只 SELECT `id, entry_type, amount_credits, balance_after_credits, created_at` | **未回傳** OpenAPI 已列的 `reference_*`；無 crew／task  enrichment |
| OpenAPI `LedgerEntry` | 已有 `reference_type`／`reference_id` | 缺 `crew_id`／`crew_title`／`task_id`（或等價 enrichment）；缺 `metadata`（可選） |
| 前端 `LedgerEntry` | 與精簡 API 對齊 | 無法顯示 crew／Task |
| Bootstrap | `active_tasks` 僅進行中；`crews` 為 catalog | **不足以**涵蓋歷史 ledger Task |
| Chart 依賴 | 僅 `motion` | 無既有 chart 元件 |

### Wallet 可重用

- `WalletPage`／`ProfileSubscriptionPage`：`api.createCheckoutSession({ product_key: 'topup_1m', … })` + toast。
- `api.getLedger()` + `ENTRY_LABELS` i18n。
- **建議抽出** `useCreditsTopUp(returnPath)`（或小 util），Credits／Subscription／Wallet 共用；本頁 return = `APP_PROFILE_CREDITS_PATH`。

---

## 2. 資訊架構／版面

```
┌─────────────────────────────────────────────┐
│ ← Profile    Profile → Credits              │
│ Credits usage              [加值 Credits]   │
├─────────────────────────────────────────────┤
│ ┌ Summary (ref-panel / HighContrastCard) ┐  │
│ │ Available · Reserved（bootstrap wallet）│  │
│ │ Spent in range: XXX Credits             │  │
│ │ (可選) Top-ups in range: +YYY           │  │
│ └────────────────────────────────────────┘  │
│ ┌ Chart panel ──────── [7天] [30天] ─────┐  │
│ │  SVG area: daily capture (spent)        │  │
│ │  tooltip on hover / tap                 │  │
│ └────────────────────────────────────────┘  │
│ ┌ Activity list ─────────────────────────┐  │
│ │ Crew title                              │  │
│ │ Task · date · entry label               │  │
│ │                            −N Credits   │  │
│ │ (row → liveTaskPath / taskPath)         │  │
│ └────────────────────────────────────────┘  │
└─────────────────────────────────────────────┘
```

**Desktop (lg+)**：Summary + Chart 可同列（Summary 窄／Chart 寬）或上下堆疊；列表全寬。  
**Mobile**：單欄；Chart 高度約 180–220px；列表列高 ≥ 44px touch。

```mermaid
flowchart TB
  subgraph page [ProfileCreditsPage]
    S[SummaryCard]
    C[CreditsUsageChart]
    L[CreditsActivityList]
  end
  API["GET /wallet/ledger (enriched)"]
  W[bootstrap wallet]
  Stripe[createCheckoutSession]
  S --> W
  S --> API
  C --> API
  L --> API
  TopUp[加值 Credits] --> Stripe
```

---

## 3. 資料來源與 API／型別變更

### 建議（優先）：後端 enrichment — 實作一次、前端零 N+1

擴充 `worker/src/wallet/routes.ts` 的 ledger 查詢：

1. 選出既有欄位 + `reference_type` + `reference_id`。
2. 當 `reference_type = 'task'` 時 LEFT JOIN：
   - `tasks` ON `tasks.id = reference_id`（且 `tasks.user_id = current user`）
   - `crews` ON `crews.id = tasks.source_id`
3. 回應欄位（建議）：

```ts
{
  id, entry_type, amount_credits, balance_after_credits, created_at,
  reference_type: string | null,
  reference_id: string | null,
  task_id: string | null,      // = reference_id when type=task
  crew_id: string | null,
  crew_title: string | null,   // crews.title；缺則 null
}
```

4. **契約**：更新 `plan/openapi.yaml` `LedgerEntry`；同步 `apps/web/src/lib/api.ts`。
5. **不必**為歷史列回填 `metadata_json`（JOIN 即可）。可選後續：新 capture 寫入 `{ crew_id }` 加速／防 task 刪除後失聯。

### 降級（若後端暫緩）

- 前端對 `reference_id` 批次／懶載 `GET /tasks/:id`（僅 UUID）取 `crew_title`。
- 風險：N+1、rate limit、舊 task 404 → UI 降級為「Task」+ 短 id。
- **不建議**當正式方案；計畫以 enrichment 為準。

### Chart 資料（前端聚合）

- 輸入：ledger `capture` 且 `amount_credits < 0`，落在選定範圍。
- Bucket：依 locale calendar day 加總 `|amount_credits|`。
- Summary `spent_in_range` = 同集合加總。
- 可選：同範圍 `topup`／`trial_grant` 正額加總顯示「加值合計」。
- Pagination：先載入第一頁（50）；若 cursor 仍落在 range 內則繼續拉（上限例如 5 頁／250 筆），避免無限 scroll 卡住 chart。

### Top-up

- 與 Subscription 相同：`success_url`／`cancel_url` 指向 `/app/profile/credits`（±`?checkout=1`）。
- Checkout 回來 toast + `refresh()` bootstrap wallet。

---

## 4. Chart 選型與互動規格

### 選型結論

| 方案 | 評價 |
|------|------|
| **自製 SVG area**（推薦） | 零新依賴；可控 a11y／token 色；符合「避免無必要重度依賴」 |
| CSS-only bars | 互動／tooltip 較難；曲線不佳 |
| recharts／visx／chart.js | 體積與 theme 磨合成本高；本期不需要 |

實作建議：`CreditsUsageChart.tsx` — viewBox 固定、width 100%；點列 = 每日 totals；`path` area 用 `--ref-purple`／`--color-accent` fill（opacity）；stroke `--color-accent`。`prefers-reduced-motion`：關閉 path 進場動畫。

### 互動

| 輸入 | 行為 |
|------|------|
| Desktop hover | 垂直指示線 + tooltip（日期 + spent Credits） |
| Touch tap | 選中該日；再 tap 空白／同點取消；tooltip 固定至取消 |
| Keyboard | 圖表容器 `tabIndex=0`；左右鍵移動焦點日；`aria-live` 讀出數值 |
| Resize | `ResizeObserver` 重算寬度；不橫向 overflow（360px 驗收） |
| Empty range | 空態文案（i18n）；不畫假資料 |

禁止在 tooltip／軸標籤出現 token、model、USD provider 成本。

---

## 5. 檔案清單與實作步驟

### 後端／契約（建議同 PR 或先行小 PR）

1. `worker/src/wallet/routes.ts` — JOIN enrichment SELECT  
2. `plan/openapi.yaml` — `LedgerEntry` 擴充  
3. `worker` 既有 wallet／ledger 測試或新增 route 測試（fixture：task-linked capture → 有 `crew_title`）

### 前端

4. `apps/web/src/lib/api.ts` — `LedgerEntry` 型別  
5. 抽出 `apps/web/src/hooks/useCreditsTopUp.ts`（或 `lib/billing/topUp.ts`）— 自 Wallet／Subscription 去重（可同 PR 或 follow-up）  
6. `apps/web/src/components/credits/CreditsSummaryCard.tsx`  
7. `apps/web/src/components/credits/CreditsUsageChart.tsx`  
8. `apps/web/src/components/credits/CreditsActivityList.tsx`  
9. `apps/web/src/pages/profile/ProfileCreditsPage.tsx` — 組裝 layout／range state／checkout toast  
10. `apps/web/src/i18n.ts` — en／zh-TW／zh-CN 新鍵；zh-CN「充值」→「加值 Credits」對齊 CONTEXT  
11. 測試：`ProfileCreditsPage.test.tsx`（mock ledger enrichment、空態、range filter）；chart 單元測 bucket 純函式  

### 建議不改（本期）

- `WalletPage` 完整帳本 UX（可選後續共用 list row）  
- `CreditDisplay` 連結目標（仍可指 `/wallet`；Credits 明細以 Profile 為準）  
- 寫入新 `metadata_json` 欄位（非必須）

### 實作順序

1. API enrichment + OpenAPI + 前端型別  
2. Summary + Activity list（含降級 UI）+ 頁內 Top-up  
3. Chart + range toggle + 互動  
4. i18n／a11y／mobile 驗收  

---

## 6. 驗收標準與風險

### 驗收

- [ ] `/app/profile/credits`：showcase tokens／`ref-panel`／`PixelButton`；無 hardcoded hex  
- [ ] 文案僅 **Credits**；無 token／model／provider  
- [ ] Summary 顯示 available／reserved（bootstrap）+ 範圍內 spent total  
- [ ] Chart responsive；hover + tap tooltip；360px 無橫向捲動  
- [ ] 列表列可見：**Crew 標題**、**Task 連結**、**Credits 金額**、時間／類型  
- [ ] 「加值 Credits」走 Stripe `topup_1m`，成功回本頁並可 refresh 餘額  
- [ ] i18n：en／zh-TW／zh-CN 齊備  
- [ ] `prefers-reduced-motion` 受尊重  

### 風險與降級 UI

| 風險 | 降級 |
|------|------|
| `crew_title` null（刪除／orphan） | 主標「未知 Crew」i18n；副標仍連 Task（若有 `task_id`） |
| `reference_type` 非 task（topup／trial／adjustment） | 列表用既有 entry label；無 Task 連結；chart **不計**進 spent（僅 capture） |
| enrichment 未上線 | 列表回退現況（type + date + amount）；Summary 仍可用 wallet；Chart 仍可依 capture 聚合，但無 crew 維度 |
| Ledger 超過分頁 | 「載入更多」或自動續拉至 range 外；標註「可能未含更早紀錄」 |
| Reserve 與 Capture 雙列易混淆 | 預設列表以 **capture** 為主；reserve／release 次要或篩選「僅顯示結算」 |

### 明確非目標

- 不在 UI 暴露 rate card／provider tokens  
- 不做即時 WebSocket；仍 focus／mount fetch  
- 不引入訂閱（Phase 2+）；Top-up only  

---

## 7. 關鍵問題（已用預設；實作前可覆寫）

1. Chart：**面積圖／30 天預設**（見 §0）— 若要長條或「依 Crew 堆疊」，需另開範圍。  
2. 列表是否顯示完整帳本（含 topup）— 預設 **消耗為主**；完整帳本留在 `/wallet`。
