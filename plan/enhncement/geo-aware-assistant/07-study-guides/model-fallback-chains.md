# Study: Model Fallback Chains（ADR-0008 vs Runtime）

## 為何重要

「Fallback」在本 repo 有嚴格定義。弄錯層級會導致：錯計費、錯品質、掩蓋 geo 缺口、違 CONTEXT「無 silent paid recovery」。

## 內部閱讀

1. `docs/adr/0008-multi-provider-routing-credit-rate-cards.md` §2 Fallback 規則  
2. `CONTEXT.md` — Worker 執行閘門、影像失敗先問用戶  
3. `worker/src/execute/dispatch.ts` — Lane B 雙層重試（bindings → 跨模型）  
4. `worker/src/execute/resolve.ts` — `pickPreferredBinding`  
5. `worker/src/tasks/replan-remaining.ts` — 需用戶批准的 replan＋新 Quote  
6. 上層 `../01-existing-approach.md`、`../03-model-geo-matrix.md`

## 外部一手來源

- OpenRouter provider routing（見 `openrouter-geo-blocks.md`）— 理解「provider 內 fallback」≠「換 logical model」

## 概念分層（務必背）

| 層級 | 允許？ | 時機 |
|------|--------|------|
| 同 logical model、下一 provider binding | ✅ | Quote 後 runtime；不提高用戶計價 |
| OpenRouter 內 `allow_fallbacks`（同 model 不同底層 provider） | ✅ 若 snapshot 允許 | runtime；需顯式設定 |
| 跨 logical model／跨 Worker 自動換 | ❌ silent | 僅 Quote **前** replacement 或 **requote** |
| Lane B `LANE_B_REGION_FALLBACK_MODELS` | ❌ 對 ADR-0008 | 應移除 |

## 動手驗證

1. 選一個 catalog Worker：列出其 `logical_model_id` 與所有 bindings。  
2. 模擬全部 bindings region-blocked：依 ADR-0008，下一步應是什麼？今日 code 做了什麼？  
3. 追一次 Capture 路徑：fallback 換模型後，rate card 是否仍綁原 logical model？

## 讀完應能回答

1. 為什麼「fallback 從不比 rate basis 更貴」依賴「同 logical model」？  
2. Preflight replacement 與 runtime fallback 的界線在哪？  
3. 移除跨模型 fallback 後，封鎖國的 PDF crew 產品上應如何表現？
