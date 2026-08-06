# 多 Provider 路由與 Credits Rate Card

狀態：accepted  
日期：2026-07-27  
補充：Wallet 語義見 ADR-0004（Quote→Reserve→Capture→Release）

## 決策

### 1. MVP 生產 AI 路徑：Runware + OpenRouter

| 項目 | 決策 |
|------|------|
| MVP user path | **Runware** 與 **OpenRouter** 雙 adapter；未來可加 provider |
| SiliconFlow | 棄用 |

同一 **logical model** 可綁定多個 provider binding。預設選 **最快且最便宜**；其餘為 fallback。

**官方 Crew 預設 binding（MVP）**：

| 路徑 | Primary |
|------|---------|
| 雪景 I2V／圖像 | **Runware** |
| PDF writer 文字 | **OpenRouter**（可 dual-bind；預設最便宜） |

### 2. Fallback 規則

- Fallback = **同一 logical model、不同 provider**（非換模型）
- 用戶斷言：fallback 只會更便宜或相近，**從不比 rate basis 更貴**
- Quote 已凍結的 ceiling 仍適用；執行時換 binding 不得提高用戶 Credits 計價
- **禁止** region-403 時跨 logical model 靜默改打其他模型（舊 `LANE_B_REGION_FALLBACK_MODELS` 已移除；見 ADR-0015）
- 同模型 bindings 耗盡且為地區封鎖 → 明示 `WORKER_GEO_UNAVAILABLE`／`NEEDS_REQUOTE`，**無** silent paid recovery

### 3. Credits Rate Card（取代複雜 Price Profile ceiling）

用戶**只看 Credits**。後端以 per-model **rate card** 計價：

| 概念 | 說明 |
|------|------|
| Rate card | 例：`30 Credits / 1,000 tokens`；同一模型可有多張（input vs output） |
| 計費 | 按 rate-card **單位批次**（例 per 1k tokens）換算 Credits；**不**對未滿批次做 `ceil`；帳本／UI 可為整數 Credits |
| **2× markup** | 在 **catalog 設價時**寫入 rate（`max_provider_cost × 2` 換算成 Credits），**Capture 時不依 live USD 重算**；公式＋ceiling **已鎖**；過渡數字 = **v0 seed**，上線前依真實成本重算 2× |
| Rate basis | Catalog credit rate 以該 logical model **最貴 provider 成本 × 2** 為準；較便宜 provider 提高平台毛利 |
| `USD_PER_CREDIT` | Top-up 匯率（例：USD 12 → 1,000,000 Credits）；與 rate card 分離 |
| Quote ceiling | `max_units × rate`（per model route）；Capture ≤ ceiling；未用釋放；會超 ceiling → **fail closed** |
| 免費模型 | Public **0 Credits**；產品名 **實習生 (intern)**；**無** Worker 底薪 |

#### 計量單位（modality A）

| 模態 | 單位 |
|------|------|
| Text | tokens（可多 rate card：input／output） |
| Image | per image |
| Video | per second（或 segment） |
| Audio | per second／chars（依 provider） |

### 4. 拓撲

```
Worker（角色，用戶可見）
    │
    ▼
Model Registry（logical model + rate cards + bindings）
    │
    ├─► Runware adapter
    └─► OpenRouter adapter
```

- **Worker = role**（作家／QA 等）；模型僅後端 route
- 用戶 **不看模型名稱／model ID**（Role-forward）；Build 只選 **職級**（實習生／中級／高級等）
- Base Worker = 官方模板；provider／model binding 僅 server-side
- **無**固定 Worker「底薪」加價

### 5. Wallet 流程（不變）

仍為 **Quote → Reserve → Capture → Release**（ADR-0004）。變更的是 ceiling／實際 Credits 的**計算來源**（rate card + max_units），不是帳本狀態機。

## 後果

- `plan/worker-catalog.json` 朝 provider-agnostic bindings + rate cards 演進（見 `plan/worker-catalog.schema.md`）；舊 `price_profile_key`／單一 `runware_model_id` 可過渡期保留
- Execution module 需 `ProviderRegistry` 註冊 **Runware + OpenRouter**；測試 mock 兩者
- Env：`RUNWARE_API_KEY`、`OPENROUTER_API_KEY`
- 定價文件與 seed 需改為 rate-card 語意；舊「720,000 Credits ≈ USD 1」內部 ceiling 常數改為 **catalog-time 2×** 敘事（對帳仍可記 `provider_cost_usd`）
- OpenAPI／platform contract §Provider 須修訂（本 sprint：**contracts 優先**於 adapters — GAP-26 priority A）
- 地區資格與 unknown→`asia_primary`：ADR-0015

## 相關

- ADR-0004（Credits 對外／usage 對內；Wallet 頁契約）
- ADR-0015（geo-aware routing；禁止跨 logical-model region fallback）
- `CONTEXT.md`、`plan/mvp-spec.md`、`plan/architecture.md`
- `plan/worker-catalog.schema.md`（bindings + rate cards）
- 契約對齊：`plan/mvp-spec-gaps.md` GAP-26
