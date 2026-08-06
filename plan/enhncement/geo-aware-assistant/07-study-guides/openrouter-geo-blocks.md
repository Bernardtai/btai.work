# Study: OpenRouter Geo-blocks 與 Provider Routing

## 為何重要

平台依賴 OpenRouter（文字）與 Runware（影像／部分 fallback）。用戶在不同國家會撞到 **region 403**；若誤解「OpenRouter 會自動換到能用的模型」，就會做出違 ADR-0008 的靜默跨模型 fallback。

## 內部閱讀（依序）

1. `docs/adr/0008-multi-provider-routing-credit-rate-cards.md` — fallback = 同 logical model  
2. `CONTEXT.md` — OpenRouter／Runware、Role-forward、Planner pin  
3. `worker/src/execute/dispatch.ts` — `LANE_B_REGION_FALLBACK_MODELS`、`isOpenRouterRegionBlockedError`  
4. `worker/src/planner/openrouter-planner.ts` — Assistant Planner 路由  
5. `worker/src/providers/registry.ts` + `worker/src/providers/text/`（openrouter 實作）— 實際 request body  
6. `plan/worker-catalog.schema.md` — bindings／rate cards  
7. 本目錄上層 `../03-model-geo-matrix.md`

## 外部一手來源

| 主題 | URL |
|------|-----|
| Provider routing（order／allow_fallbacks／require_parameters／data_collection／zdr） | https://openrouter.ai/docs/guides/routing/provider-selection |
| ZDR | https://openrouter.ai/docs/guides/features/zdr |
| Provider logging／privacy | https://openrouter.ai/docs/guides/privacy/provider-logging |
| Sovereign AI／EU endpoint | https://openrouter.ai/docs/guides/features/sovereign-ai |
| Models API | https://openrouter.ai/docs/api/api-reference/models/get-models |
| Auto Router | https://openrouter.ai/docs/guides/routing/routers/auto-router |
| OpenAI supported countries（底層限制例） | https://developers.openai.com/api/docs/supported-countries |

> 注意：endpoint／pricing／支援國家皆會變；任何 seed 必須帶 `retrieved_at`／expiry。

## 動手驗證

1. 讀 `dispatch.ts`：列出 region-blocked 時會嘗試的 model id，對照 catalog 該 Worker 的 `logical_model_id` — 是否同一 logical model？  
2. 搜尋 openrouter client 是否已送 `provider.order`／`allow_fallbacks`／`zdr`。  
3. 用 staging／mock 回放一則 `not available in your region` 錯誤字串，確認 regex 會命中。

## 讀完應能回答

1. 為什麼「換 Kimi」在今日 code 能跑，但產品上仍算 bug？  
2. ZDR 能不能拿來宣稱資料在歐盟處理？  
3. 平台應如何凍結 OpenRouter provider preferences 才不算「依賴預設 fallback」？  
4. Auto Router 若要用，邊界應鎖在哪裡（原文：Assistant text only）？
