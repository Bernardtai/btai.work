# Cloudflare-first 實作狀態（2026-08-15）

> 對齊計畫：`.cursor/plans/cloudflare-first_實作_*.plan.md`  
> 規格 SSOT：[final-approach.md](./final-approach.md) · HK probe：[hk-model-probe.md](./hk-model-probe.md)  
> 範例提示／驗收：[official-crew-example-prompts.md](./official-crew-example-prompts.md) · [post-production-test.md](./post-production-test.md)

## 已落地

| Wave | 內容 | 狀態 |
|------|------|------|
| 0 | `wrangler.jsonc` `ai` binding；`WORKERS_AI_INFERENCE=off\|shadow\|enforce`；`Env.AI` | ✅ wrangler **dev + production vars = enforce**（code unset 仍 off，給測試） |
| 1 | `workers-ai` text adapter；`pickPreferredBinding` 無 OR 特權；Lane B 全 bindings；live 禁 mock | ✅ |
| 2 | catalog seed：`writer/researcher/QI/planner.*.glm-4.7-flash`；rate cards；`CATALOG_VERSION=2026-08-14-workers-ai-glm-v1` | ✅ repo seed · **production Admin republish 未完成** |
| 3 | `completeCatalogText`；官方文字 pipeline 讀 Quote bindings；官方文字 Crew → glm；planner preferOfficialDefault | ✅ 另：CF-only glm 在 off/shadow 也接受 CF（否則官方文字步全滅） |
| 3c | 官方文字 pipeline 加 zh-TW／anti-leak guardrails（`official-text-rules.ts`） | ✅ 2026-08-15 |
| 4 | Chat poll-max **soft-timeout**（不 persist `failed`）；getTask 網路錯誤退避 3 次 | ✅ |
| 5 | toMarkdown flag 維持 **off**；OCR Gemma-4 worker **draft／!runtime_ready** 直到帶圖 probe | ✅ 閘門就緒 |
| 6 | Home 官方 Crew 範例廊（12 提示、可複製／可開規劃） | ✅ 2026-08-15 · 消費者 UI 不露模型名 |

## 2026-08-15 實測摘要

| 測項 | 結果 |
|------|------|
| Unit（planner／catalog-text／execute／geo／home gallery） | **99 passed** |
| 本機 `planner-cf-platform-proxy-probe` | **PASS** `workers-ai` glm-4.7-flash · draft 選 glm writer／QI · 無 leak |
| Production `post-production-test.mts` Stage A | **FAIL**：build-crew 選了 `writer.mid.deepseek-v4-flash`（glm 不在生產 allowlist） |
| Production Stage B `official.qa-polished-brief-pack` | **FAIL** Quote `WORKER_REF_UNKNOWN: writer.mid.glm-4.7-flash` |
| REST `/ai/run` + 現有 deploy token | 仍預期 401；改走 `env.AI` binding |

## Ops 上線前（仍必做）

1. **Admin republish** catalog `2026-08-14-workers-ai-glm-v1`（workers **與** official crew steps 必須同一版）。現況：Crew 步驟已指 glm，員工未進 published roster → Quote 400。
2. **Deploy Worker**（本 repo 已把 `WORKERS_AI_INFERENCE=enforce`）。未 deploy 前生產仍走舊 vars。
3. Dashboard 另建 API token：**Account → Workers AI → Edit**（僅 REST／本機探測；Worker `env.AI` 不靠它）。
4. Republish + deploy 後重跑：`npx tsx scripts/post-production-test.mts`（可加 `--d1`）。
5. **D1 `0019_planner_attempts_workers_ai`：** local ✅ · production remote ✅（2026-08-14）。

## Wave 5 — 讀文件閘門（本波不開 live）

| 開關 | 預設 | 何時開 |
|------|------|--------|
| `ATTACHMENT_TO_MARKDOWN` | **off** | `ai` binding + token OK 後，staging 驗 jpeg／png／webp／born-digital PDF／xlsx；**PPTX 永不送 CF** |
| `document_ocr.junior.gemma-4-26b-a4b-it` | draft／`runtime_ready:false` | Gemma-4 **帶圖** HK probe PASS 後才 ready |
| `official.document-intelligence` | 維持 local born-digital | OCR ready 後才可另 Launch Standard 加步 |

**不要**獨立 Cloudflare OCR 產品。xlsx = parse not OCR。掃描 PDF 在 OCR ready 前維持 honesty `partial`。

## 刻意未做

- 官方插圖改 FLUX；影片改 CF 第三方
- intern 綁付費 `@cf/`
- Durable generation allowlist 擴大
- 雪景內鏈 vision 改 Gemma-4（帶圖 probe 仍 open）
- Planner 已切 glm（2026-08-14）：Workers AI primary → Runware DeepSeek fallback；**不再**打 OpenRouter。生產 allowlist 未含 glm 時 draft 會落到 DeepSeek mid writer（2026-08-15 已見）。
