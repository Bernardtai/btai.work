# Study: Dual Gate Policy

## 為何重要

只用 `request.cf.country` 通過「用戶在支援清單」**不足以**證明平台用的 OpenRouter／OpenAI account、egress IP、endpoint 也被允許。兩個問題證據不同，必須 **AND**。

## 內部閱讀

1. 上層 `../00-validation.md`、`../02-target-scheme.md`  
2. 原文 §2.3、§3.3A（`isGlobalOnlyEligible`）  
3. `worker/src/providers/health.ts` — 為何 health 不是 eligibility  
4. OpenAI supported countries（外部）—「提供存取」風險語意  

## 兩個 Gate

| Gate | 問題 | 輸入（例） | 非輸入 |
|------|------|------------|--------|
| A. User-country product | 產品能否向**這次請求**提供服務？ | CF country、policy allow／deny、unknown 規則 | colo、Accept-Language |
| B. Provider account／egress | **平台帳號＋endpoint＋egress** 是否被合約允許？ | account class、endpoint region、egress profile、contract revision、attestation | CF country 當成功證據 |

`eligible = A ∧ B ∧ runtime_ready ∧ ¬circuit ∧ privacy ∧ cost…`

## Unknown

- `unknown`／`XX`：不可裝成 `US`。  
- **✅ 已裁決（`08`）**：unknown → market tier **`asia_primary`**（`asia_default_capability_closed`）；Quote 後仍 capability／logical-model 封閉。  
- 原文終態：`isGlobalOnlyEligible` — 保留為 P2+ 合規標籤，**不是** P0 unknown 唯一出口。  
- 舊計畫：MVP fail-open — **已作廢**。  
- **學習重點**：分清「服務可用性預設」vs「計費完整性封閉」；能說出為何 Asia-default 優於兩極。

## 動手驗證

1. 寫真值表：A pass/fail × B pass/fail → 四格只有一格可呼叫 provider。  
2. 舉例：用戶在 TW（假設 OpenAI 允許），但平台 egress／帳號不被允許 → 應拒絕，即使 gate A pass。  
3. 說明為什麼 region 403 **事後**不能代替 gate A／B 的事前政策。  
4. 對照 [`../08-decision-fail-policy-and-flows.md`](../08-decision-fail-policy-and-flows.md)：unknown 為何不是 unrestricted、也不是空 global_only。

## 讀完應能回答

1. 為什麼「雙 gate」比「單一 geo_policy on route」更不易踩 ToS？  
2. `global_unspecified` 為什麼不能當成 unknown 放行？  
3. P0 若只實作 gate A，gate B 最小可接受的 stub 是什麼（手動核准表）？  
4. `asia_primary` 與 fail-open／fail-closed 各差在哪？
