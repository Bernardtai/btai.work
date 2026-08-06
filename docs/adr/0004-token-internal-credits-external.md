# 內部 Token 計量、對外 Credits 顯示

狀態：accepted  
修訂：2026-07-27 — 計價來源改指向 **Rate Card**（ADR-0008）；Wallet 語義不變

## 決策

btai.work 使用**雙層計價**，職責分離：

| 層 | 名稱 | 誰看見 | 用途 |
|----|------|--------|------|
| **內部** | Provider Token／計費單位 + USD cost | Admin、Pricing Service、對帳 | 追蹤 Runware／OpenRouter 等 provider 實際用量與成本；校準 rate card |
| **對外** | **Credits** | 用戶 UI、Stripe、Wallet、Quote | 唯一用戶-facing 貨幣；購買、預留、結算 |

用戶介面、Stripe 產品描述、Landing、Wallet **不得**出現「Token」「model tokens」「provider cost」字樣。

## 轉換規則（MVP）

> **Rate card 細節與 2× markup**：見 **ADR-0008**（覆寫舊 Price Profile ceiling／720k 常數為主的敘事）。

1. **Quote 前**：Pricing module 依各 step 的 **rate card** 與 `max_units` 計算 `estimated_credits` 與 `max_reserved_credits`（ceiling = `max_units × rate`）；**不**依當次 live USD 變價
2. **執行後**：Provider adapter 回傳 `usage`（例：`input_tokens`、`output_tokens`、`duration_seconds`、`image_count`、`provider_cost_usd`）寫入 `task_steps.provider_usage_json`
3. **結算**：`actual_credits = f(usage_units, rate_card)` 整數 Credits；若會超過 Quote ceiling → **fail closed**，不悄悄改價；未用 Credits **Release**
4. **2× markup**：於 **catalog 設價時** bake-in（基準 = 該 logical model 最貴 provider 成本 × 2）；Capture **不**重算 live FX
5. **`USD_PER_CREDIT`**：僅 Top-up 匯率（例 USD 12 → 1,000,000 Credits）
6. **Wallet 顯示**：可用 Credits、預留 Credits、實際消耗、釋放 Credits；ledger 條目類型用戶可讀標籤（加值、試用、製作、退回）

過渡期：seed 仍可能出現 `price_profile_key`；Pricing module 應映射到 rate cards（見 `plan/worker-catalog.schema.md`）。

## Wallet 頁 MVP 顯示契約

```
餘額卡
  可用 Credits：{available}
  預留 Credits：{reserved}（進行中任務）

說明（折疊）
  「Credits 是平台計價單位。製作前會顯示預計與最高預留；完成後結算實際消耗。」
  （三語 i18n key: wallet.creditsExplainer）

交易記錄每列
  日期 | 類型（試用／加值／製作／退回）| ±Credits | 餘額快照（可選）
```

**禁止**：在 Wallet 或 Quote 顯示 token 數、USD 成本、模型名稱。

## 帳本狀態機（不變）

**Quote → Reserve → Capture → Release**。本 ADR 管「用戶只看 Credits」；rate 如何算出見 ADR-0008。

## 後果

- D1 `task_steps` 必須保存 provider usage；`ledger_entries` 只記 Credits 整數
- Golden tests 以 Credits 斷言；provider usage 另表校準
- 術語表：`CONTEXT.md` 中 Credits 為用戶詞；Rate Card 為後端詞；內部文件可用「provider token」指 model billing unit，但 Avoid 在用戶文案混用
