# Geo Enforce Live Smoke — v1.10.0（2026-08-11）

> 位置：`btai/Ops/geo-enforce-smoke-2026-08-11.md`
> 目的：驗證 `GEO_ROUTING_MODE=enforce` 上 production 後，asia_primary 用戶嘅 chat build-crew **唔會**再揀 Gemini worker，文字 worker 用 DeepSeek V4 Flash 0731。
> 觸發：Bernard 報告 chat `chat_1780273b426847f3`（SIN/APAC）plan 揀咗 `writer.mid.gemini-3.5-flash-lite`（asia_primary 下應 ban）。根因 = 舊 prod `GEO_ROUTING_MODE=shadow`（geo 冇套用）。

## 改動
| 檔案 | 改動 |
|------|------|
| `wrangler.jsonc` `env.production.vars.GEO_ROUTING_MODE` | `shadow` → `enforce`（top-level vars 留 shadow = local dev） |
| `scripts/geo-enforce-smoke.mts`（新） | 生產 smoke：重現報告嘅 chat 流程（起 session → 跟 clarify → build-crew）→ assert plan 冇 Gemini worker |
| `.gitignore` | 加 `.hermes/`（local session state，唔入 release commit） |

## Release
- **v1.10.0**（minor）`bash scripts/release.sh 1.10.0`
- Gates 全綠：vitest **1172/0 fail** · lifecycle **PASS** · assistant eval **9/9**
- `/v1/health` → `version: 1.10.0, ok:true, GEO_ROUTING_MODE=enforce`
- Worker 已 deploy；無 frontend 改動 → 無 Pages deploy

## 生產真實 smoke（asia egress）
```
PROD_TEST_COOKIE=... npx tsx scripts/geo-enforce-smoke.mts
```
- Session `chat_9a158424ad314b26` —— D1 meta：**served_by_region=APAC, colo=SIN** ⇒ `asia_primary`
- Build-crew 結果：`研究員=wkr_c776…(researcher.junior.deepseek-v4-flash)` + `文件組裝員=wkr_147e…(document_assembler.utility.local)`
- **`hasGemini: false`** ✅ —— enforce 正確排除 asia_primary 下嘅 Gemini worker
- Repo 內 worker 已確認：`writer.mid.deepseek-v4-flash` 用 DeepSeek V4 Flash 0731（OpenRouter `deepseek/deepseek-v4-flash-0731` priority1 → Runware fallback）

## 結論
- **根因修復**：enforce 已上 production；asia/unknown 用戶 chat/quote 唔會再出 Gemini，文字自動用 DeepSeek V4 Flash 0731。
- 舊報告 `chat_1780273b426847f3` 嘅 plan 喺 shadow 下產生；enforce 後重跑會 remap 去 DeepSeek。可選 replan 該 crew。
- 已知 gap（12-report 延續）：無 runtime_ready Minimax 媒體 worker；若 media class 被擋無 peer → `WORKER_GEO_UNAVAILABLE`（設計上不假裝 DeepSeek 做 video）。本輪只文字，唔涉 media。

## 後續
- 每次 release 後跑一次 `geo-enforce-smoke.mts` 作 regression guard。
- （可選）`--expect=other_known` 由 US egress run → 驗 Gemini 仍保留。
