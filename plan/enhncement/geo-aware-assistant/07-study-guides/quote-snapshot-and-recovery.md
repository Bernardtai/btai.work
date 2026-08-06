# Study: Quote Snapshot 與 Recovery

## 為何重要

Geo 替換若發生在「已 Quote／已 Reserve」之後且換了 logical model，會破壞 ceiling、用戶同意與「無 silent paid recovery」。穩定系統的關鍵是：**何時可換、換什麼、誰要再同意**。

## 內部閱讀

1. `docs/adr/0004-token-internal-credits-external.md`（Wallet 語意）  
2. `docs/adr/0008-multi-provider-routing-credit-rate-cards.md` — ceiling、Capture  
3. `worker/src/pricing/my-crew-quote.ts` — freeze catalog／steps／bindings  
4. `worker/src/quotes/service.ts` — execution snapshot hash  
5. `worker/src/tasks/replan-remaining.ts`  
6. `CONTEXT.md` — 影像失敗先問用戶  
7. 上層 `../02-target-scheme.md` pipeline §4–5  
8. 原文 §8（replacement／TTL×ADR-0013）

## 時間線規則

```text
Pre-Quote (preflight)
  ✅ 可跨 logical model／職級（replacement family + 完整重計價）
  ✅ 可因 geo 換人

Post-Quote / Post-Reserve
  ✅ 同 logical model、frozen binding 順序內 fallback
  ❌ 不可靜默換 logical model
  ❌ 不可超 ceiling
  → 需要：needs_requote + 用戶確認

Durable job already submitted
  ✅ poll／finalize
  ❌ 不因 policy TTL 再 submit 一次
```

## 動手驗證

1. 讀 Quote DTO（`plan/openapi.yaml`）：哪些欄位已 Role-forward？policy snapshot 應放 server-only 哪裡？  
2. 假設 Reserve 後 Admin publish 新 geo policy：應 invalidate 還是沿用 frozen？原文立場是什麼？  
3. 對照 ADR-0013 pilot：sleep 跨過 decision expiry 後，正確動作是什麼？

## 讀完應能回答

1. 為什麼 Queue 重送可能「越過」policy expiry？要在哪裡閘？  
2. `policy_decision_id` 最小要凍結哪些欄位？  
3. Official 未遷移到 snapshot consumption 前，能否宣稱 geo auto-substitution？
