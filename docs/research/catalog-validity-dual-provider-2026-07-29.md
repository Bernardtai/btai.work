# Catalog validity & dual-provider audit（2026-07-29）

> Seed：`plan/worker-catalog.json` · version **`2026-07-29-dual-provider-v1`**  
> 方法：OpenRouter live `/api/v1/models`＋`/images/models`；Runware `modelSearch`＋`textInference includeCost` 探測。

---

## A) Validity classification

| Route | Class | Notes |
|-------|-------|-------|
| `lm.gemma-4-31b-it-free` | Valid AI（OR＋RW） | OR free；RW `google:gemma@4-31b` 有價；intern 產品仍 `intern.zero` |
| `lm.deepseek-v4-flash` | Valid AI（OR＋RW） | OR `deepseek/deepseek-v4-flash`；RW **`deepseek:v4@flash`**（已確認） |
| `lm.gemini-3.5-flash-lite` | Valid AI（OR only） | RW `modelSearch` 有 `google:gemini@3.5-flash-lite`，但 **textInference 拒絕** → 不綁 |
| `lm.gemini-3.1-pro-preview` | Valid AI（OR＋RW） | OR preview＋customtools；RW `google:gemini@3.1-pro` |
| `lm.kimi-k2.6` | Valid AI（OR＋RW） | OR `moonshotai/kimi-k2.6`；RW `moonshotai:kimi@k2.6`（**較貴** → rate basis） |
| `lm.qwen3.5-35b-a3b` | Valid AI（OR only） | Runware 無對應 35B-A3B AIR |
| `lm.seedream-5.0-lite/pro` | Valid AI（RW only） | OR 僅 Seedream **4.5**，非同邏輯模型 |
| `lm.riverflow-2.0-fast` | Valid AI（RW＋OR image） | RW AIR＋OR `sourceful/riverflow-v2-fast` |
| `lm.seedance-*` / `lm.kling-*` | Valid AI（RW only） | 影片無對應 OR endpoint |
| `lm.speech-unbound` | Deferred（TTS） | 無穩定 TTS binding；placeholder rate |
| ~~`lm.utility-local`~~ → **`tool.local`** | **Local tool（非 AI）** | `kind: local_tool`；`logical_model_id: null`；空 bindings |

### Utility 架構修正

- 刪除假模型 route `lm.utility-local`／`logical_model_id: utility-local`
- 新 route：`tool.local`（`kind: local_tool`）
- Workers（`video_editor`／`document_compiler`／`format_converter`）：`worker_kind: local_tool`、`logical_model_id: null`
- Admin 列表／詳情顯示「本地工具（無 AI 模型）」，不再像壞掉的 provider 模型

Worker id 仍含 `utility-local` slug（穩定鍵／crew 引用）；語意上已不是 AI logical model。

---

## B) Dual-provider bindings added

| Logical model | OpenRouter | Runware | Max-cost basis |
|---------------|------------|---------|----------------|
| DeepSeek V4 Flash | `deepseek/deepseek-v4-flash` $0.14/$0.28 | `deepseek:v4@flash` ~$0.076/$0.153（probe） | **OR** |
| Kimi K2.6 | `moonshotai/kimi-k2.6` $0.646/$2.72 | `moonshotai:kimi@k2.6` ~$0.90/$4.20（probe） | **RW** → vision mid **150 / 700** Credits/1k |
| Gemma 4 31B | `google/gemma-4-31b-it:free` $0 | `google:gemma@4-31b` ~$0.10/$0.30 | RW cost 僅 Admin；產品 0 Credits |
| Gemini 3.1 Pro | preview＋customtools $2/$12 | `google:gemini@3.1-pro` $2/$12 | 持平 |
| Riverflow 2.0 Fast | `sourceful/riverflow-v2-fast`（Image API） | `sourceful:riverflow-2.0@fast` | ~$0.02/image（provisional） |

**未 dual（有理由）**：Gemini 3.5 Flash Lite、Qwen3.5-35B-A3B、Seedream 5.x、Seedance、Kling、Speech。

---

## C) Rate formula（unchanged）

`credits = round2(usd × 2 × (1_000_000/12) [/1000 for tokens])`；basis＝max-cost binding。

---

## D) Reload / verify

```bash
node docs/research/scripts/enrich-worker-catalog.mjs
node docs/research/scripts/validate-worker-catalog.mjs
# Dev：ENVIRONMENT=development 且 catalog_version base 不符 → Admin 請求自動覆寫 draft+published
# 或 Admin →「從 seed 重載 draft」→ confirm RELOAD_DRAFT_FROM_SEED → 發布
```

驗證重點：DeepSeek 詳情應見 **openrouter + runware**；utility 員工顯示 **local_tool**；`lm.utility-local` 不存在。

*更新：2026-07-29 · dual-provider-v1*
