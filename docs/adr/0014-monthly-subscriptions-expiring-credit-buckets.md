# 月訂閱與到期 Credit Buckets

狀態：accepted  
日期：2026-08-03  
補充：Credits 顯示與 Rate Card 見 ADR-0004、ADR-0008

## 背景

既有 Wallet 只有 `balance_credits`／`reserved_credits` projection，足以支援永不失效的 Top-up，無法表達「每個 billing period 發放、期末到期、不 rollover」的月訂 Credits。若 Reserve 不保存 bucket allocation，期末亦無法判定應 Capture、退回或到期。

本 ADR 正式覆寫先前「訂閱僅 Phase 2 原型」敘事。Phase 0＋1 落地資料契約、bucket ledger 與 feature-flag seam；Phase 2 worker 側已接 Stripe Customer、subscription Checkout、`invoice.paid`／subscription webhooks、Portal 與 expiry sweep。`SUBSCRIPTIONS_ENABLED` 閘控購買／UI／月訂 grant 入口；已遷移帳本的 writer／expiry 為 per-user one-way。React Profile 訂閱頁已接線。

## 決策

### 1. 月訂方案

| 方案 | 月費（USD） | 每 billing period Credits |
|------|-------------|----------------------------|
| Starter | 9.90 | 1,000,000 |
| Pro | 29.90 | 5,000,000 |
| Expert | 99.00 | 20,000,000 |

- 月訂 Credits 只屬於該 billing period，於 `current_period_end` 到期，**不 rollover**。
- 方案切換於下一 billing period 生效，**不 proration**。
- Stripe `invoice.paid` 是唯一可發放月訂 Credits 的事件；每張 invoice 以唯一鍵最多發一次。
- `SUBSCRIPTIONS_ENABLED` 預設 `off`。flag off 時月訂 Checkout／Portal／invoice grant fail-closed；Top-up 路徑不受影響。Stripe Customer、subscription Checkout、`invoice.paid` webhook、Portal 與 expiry sweep 已在 worker billing 模組接線（React UI 另軌）。

### 2. Bucket ledger 是權威，Wallet 是 projection

`credit_buckets` 保存每次 grant 的 Credit 守恆：

```
granted = available + reserved + captured + expired
```

來源：

- `subscription`：必須有 `expires_at`
- `topup`：永不失效
- `legacy_mixed`：歷史 Wallet 回填；永不失效，**不猜測原始來源**
- `trial`／`adjustment`：依 grant 契約可到期或不失效

`wallets.balance_credits = SUM(credit_buckets.available_credits)`；`wallets.reserved_credits = SUM(credit_buckets.reserved_credits)`。`wallets` 保留作讀取 projection 與相容 API，不再是 flag 開啟後的財務真相來源。

### 3. 消耗與到期

Reserve 採 FEFO：

1. 有到期日者按最早 `expires_at`
2. 其他永不失效 bucket
3. `topup` 最後

一個 Reserve 可拆成多筆 `credit_reservation_allocations`。Capture／Release 必須依原 allocations 結算，不可重新選 bucket。

- bucket 到期時只把 `available → expired`；**reserved 不清除**
- 已 Reserve 的 allocation 即使 bucket 已到期，Capture 仍可成功
- Capture 未使用部分：若 bucket 已到期則直接 `expired`，否則回 `available`
- Release：若 bucket 已到期則直接 `expired`，**不可復活**

### 4. 冪等與競態

- `credit_buckets.grant_key` 全域唯一；相同 facts 重送為 idempotent replay，不同 facts 共用 key 必須 fail closed
- `(user_id, reference_type, reference_id)` 唯一識別 Reservation
- `subscription_invoice_grants.stripe_invoice_id` 唯一
- 所有 bucket、allocation、Wallet projection 與 ledger entry 變更放在同一 D1 `batch`
- `credit_ledger_operations` 以 Wallet revision／餘額作 optimistic guard；stale writer 觸發 CHECK，使整個 batch rollback
- 不接受 batch 後補償來假裝原子性

### 5. 遷移 seam

- `SUBSCRIPTIONS_ENABLED` 只閘控**購買／UI／月訂 webhook grant 入口**（Checkout／Portal／`invoice.paid` fail-closed when off）
- **Per-user one-way ledger：** 一旦該 user 已有 `credit_buckets`、`subscriptions` 或 `payment_fulfillments`，後續 Task Reserve／Capture／Release／Top-up／expiry **永遠走 bucket writer**，即使之後把 global flag 關掉
- flag 首次開啟（或 user 首次進入 bucket 路徑）時：寫入前將歷史 Wallet 回填為 `legacy_mixed`
- 同一 Task 不可同時由 legacy Wallet writer 與 bucket writer 寫入
- Top-up **一律**以 `grant_key`（`topup:payment:{id}`）＋`payment_fulfillments` 唯一鍵冪等入帳，flag off 亦同；建立永不失效 `topup` bucket
- Expiry sweep／lazy expiry：只要有到期 available buckets 就執行，**不**因 flag off 停掉

### 6. Invoice grant 與 coupon

- `invoice.paid` 是唯一月訂 grant 事件；選 **allowlisted subscription Price line**（不取 `lines.data[0]` 盲信）
- 校驗 `currency=usd`、`quantity=1`、invoice `status=paid`（若有）
- **Coupon／折扣不改變 Credits：** 只要 paid + allowed recurring line，發放該 plan 的 full `credits_per_period`（不依 `amount_paid` 比例縮減）
- Grant replay（含 crash 後重送）必須 reconcile `plan_key`／`current_period_*`／`incomplete|past_due|… → active`

## 資料模型

- `stripe_customers`
- `subscriptions`
- `credit_buckets`
- `credit_reservations`
- `credit_reservation_allocations`
- `subscription_invoice_grants`
- `credit_ledger_operations`（D1 batch optimistic guard）
- `payment_fulfillments`（top-up 冪等 guard）
- `stripe_webhook_events.claim_owner_token`／`claim_expires_at`（webhook lease）

既有 `payments`、`stripe_webhook_events`、`ledger_entries` 與 `wallets` 保留。

## 後果

- 下一階段為 Profile／Wallet React UI 與營運 Stripe Dashboard 設定（Portal 無 proration、允許的 Price allowlist）；不得另建第二套 Credits writer
- expiry sweep 可由排程或讀／寫前觸發；重跑必須冪等；**已遷移帳本不因 flag off 停止到期**
- 對帳可檢查 bucket 守恆、allocation 守恆與 Wallet projection 三層 invariant
- 歷史來源無法可靠重建，因此只標記 `legacy_mixed`，不把舊 Credits 誤分類為 Top-up 或 promotional
- Global flag 關掉**不能**把已有 buckets 的 user 退回 legacy writer

## 相關

- ADR-0004（Credits 對外、Wallet 狀態機）
- ADR-0008（Rate Card、Capture ceiling）
- `worker/migrations/0015_subscription_credit_buckets.sql`
- `worker/migrations/0017_webhook_claim_lease.sql`
- `worker/src/ledger/buckets.ts`
