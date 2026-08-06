# Catalog cleanup v2（2026-07-29）

> Seed：`plan/worker-catalog.json` · version **`2026-07-29-catalog-cleanup-v2`**  
> 方法：OpenRouter live `/api/v1/models`；Runware `modelSearch`（category=text）＋`textInference includeCost`。

---

## DeepSeek V4 Flash

| 問題 | 結論 |
|------|------|
| 是否免費？ | **否**。OR live `$0.14 / $0.28` per M tokens；RW `deepseek:v4@flash` 探測有成本 |
| Admin `route · logical_model_id · context · providers` | **正確 metadata**，未宣稱免費 |
| context `1048576` | **正確**（OR `context_length`） |
| providers `openrouter + runware` | **正確** dual binding |
| 舊 `clerk.intern.deepseek-v4-flash` | **已刪**：付費模型不當 intern／0 Credits |

---

## Free models（雙端）

Live 結論：**沒有**文字模型在 OR＋RW 皆為 $0。

| 模型 | OR | RW | Worker |
|------|----|----|--------|
| Gemma 4 31B | `:free` $0 | `google:gemma@4-31b` 有價 | `clerk.intern.gemma-4-31b-it-free`（雙綁；產品 0） |
| Gemma 4 26B A4B | `:free` $0 | 無對應 | `clerk.intern.gemma-4-26b-a4b-it-free`（OR-only） |
| Nemotron 3 Nano Omni | `:free` $0 | 無 | `clerk.intern.nemotron-3-nano-omni-free`（OR-only） |
| gpt-oss-20b | `:free` $0 | 僅 120b 且 textInference 無效 | `clerk.intern.gpt-oss-20b-free`（OR-only） |

---

## 移除

- `clerk.intern.deepseek-v4-flash`
- `clerk.intern.qwen3.5-35b-a3b`＋route `lm.qwen3.5-35b-a3b`

---

## Reload

```bash
node docs/research/scripts/cleanup-worker-catalog.mjs  # already applied
node docs/research/scripts/enrich-worker-catalog.mjs
node docs/research/scripts/validate-worker-catalog.mjs
# Dev：ENVIRONMENT=development → Admin GET draft/published 自動覆寫 seed base 不符
```

*更新：2026-07-29 · catalog-cleanup-v2*
