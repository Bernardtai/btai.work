# GAP-29：Catalog seed 盤點與欄位對照

> **狀態**：partial close（2026-07-28）— **identity fix**：one worker = one logical model  
> **權威機讀**：`plan/worker-catalog.json`（`catalog_version`: `2026-07-28-rate-formula-v1`）  
> **深模組**：Catalog 擁有驗證與 draft→publish；Admin UI 經 Catalog seam 寫入

---

## 一句話（GAP-29）

Worker／Model catalog 表達 **abilities、rate_cards、tags、config、base_prompt**，且 **每位員工綁定恰好一個邏輯模型**；同職稱可有多名員工（不同模型／人名／id）。

---

## 身份規則（2026-07-28）

| 規則 | 說明 |
|------|------|
| Worker 唯一鍵 | `{role}.{tier}.{logical_model_slug}`（例 `clerk.intern.deepseek-v4-flash`） |
| 禁止 | 僅 `role.tier`（如 `clerk.intern`）當主 id |
| Job title／tier | 屬性，可重複 |
| model_routes | 鍵 `lm.{logical_model_id}`；worker → 1 route |
| bindings | 同模型多 provider；不可混不同模型 |
| base_prompt | 跟隨用戶語言＋結構化詳答；禁止角色扮演人設 |

---

## A) 用戶需求 → schema 欄位對照

| # | 用戶要的 | Schema 欄位（現行） | 掛在哪 | 本 pass |
|---|----------|---------------------|--------|---------|
| 1 | Model name（邏輯／provider） | `logical_model_id`；`bindings[].provider_model_id` | worker + `model_routes` `lm.*` | ✅ |
| 2 | Preference／specialty tags | `specialties[]`；`search_tags[]` | Worker | ✅ |
| 3 | Worker display name + stable id | `id`（含 model slug）；`person_names` | Worker | ✅ 重定 |
| 4 | Base prompt | `base_prompt`（語言跟隨＋結構） | Worker | ✅ 重寫 |
| 5 | Type／role family | `role_family`／`role_title`／`tier`（非唯一） | Worker | ✅ |
| 6 | Rank／tier | `tier` + `tier_taxonomy` | Worker | ✅ |
| 7 | Per binding：provider + pricing | `bindings[]` + 可選 `config_overrides` | worker／route | ✅ |
| 8 | Initial credit charge | `rate_cards` + `rate_card_ids` | top-level + worker | ✅ provisional |
| 9 | Configurable options | `config_schema`；`abilities` | `model_routes` | ✅ |
| 10 | Admin view／config | draft→publish；reload-from-seed | Catalog／Admin | ✅ |

---

## B) v0 Worker 狀態表（11）

| worker_id | 人名 | tier | logical | base_prompt | rates | bindings |
|-----------|------|------|---------|-------------|-------|----------|
| `quality_inspector.junior.deepseek-v4-flash` | Mr Ben | junior | deepseek-v4-flash | ✅ | 🟡 | OpenRouter live $ |
| `writer.mid.gemini-3.5-flash-lite` | Ms Wen | mid | gemini-3.5-flash-lite | ✅ | 🟡 | OpenRouter live $ |
| `graphic_designer.junior.seedream-5.0-lite` | Ms Lin | junior | seedream-5.0-lite | ✅ | 🟡 | Runware research |
| `image_editor.mid.riverflow-2.0-fast` | Mr Ray | mid | riverflow-2.0-fast | ✅ | 🟡 | Runware（cost provisional） |
| `animator.mid.seedance-2.0-fast` | Ms Snow | mid | seedance-2.0-fast | ✅ 雪景結構 | 🟡 | Runware |
| `video_generator.junior.seedance-2.0-mini` | Mr Clip | junior | seedance-2.0-mini | ✅ | 🟡 | Runware |
| `voice_actor.junior.grok-stt-1.0` | Ms Vox | junior | grok-stt-1.0 | ✅ | ✅ | ✅ STT（OpenRouter；legacy speech-unbound） |
| `format_converter.utility.utility-local` | Mr Bind | utility | null | ✅ | ✅ 0 | — |
| `clerk.intern.gemma-4-31b-it-free` | Intern Kai | intern | gemma-4-31b-it-free | ✅ | ✅ 0 | OpenRouter free |
| `clerk.intern.deepseek-v4-flash` | Intern Flash | intern | deepseek-v4-flash | ✅ | ✅ 0 provisional absorb | OpenRouter paid |
| `clerk.intern.qwen3.5-35b-a3b` | Intern Qian | intern | qwen3.5-35b-a3b | ✅ | ✅ 0 provisional absorb | OpenRouter paid |

---

## C) 資料來源

- OpenRouter live `/api/v1/models`（2026-07-28）：context、pricing／M、modalities（DeepSeek／Gemma／Qwen／Gemini／Kimi…）
- Runware：research CSV／md（Seedream／Seedance 單價；部分 provisional）
- Credits：多數仍 `provisional: true`（2× 重算待上線前）

---

## D) 本地 draft 刷新

1. 重啟 Worker（確保 seed JSON 已重新打包）  
2. Admin「從 seed 重載 draft（危險）」→ `RELOAD_DRAFT_FROM_SEED`  
3. 檢查 `/workers`「模型」欄與收費 →「發布變更」  
4. `sync-seed-overlays` **不足以**遷移舊 id 或覆寫已有成本  
5. 或清空 `catalog_documents` 後重啟  

驗證 seed：`node docs/research/scripts/validate-worker-catalog.mjs`  
Enrich：`node docs/research/scripts/enrich-worker-catalog.mjs`

---

## E) 剩餘缺口

- Consumer `0002_mvp_seed.sql`／前端 mock 仍可能引用舊 id  
- TTS unbound  
- 正式 2× Credits  
- DeepSeek／Qwen 當實習生 0 Credits = 產品吸收（provisional），上線前須決策

---

## 相關

- `plan/worker-catalog.schema.md` · `plan/worker-roster.md` · `plan/admin-panel.md`
