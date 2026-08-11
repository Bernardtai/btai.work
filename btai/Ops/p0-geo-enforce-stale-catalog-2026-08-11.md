# P0 Incident — Geo enforce broke official crews (2026-08-11)

> 位置：`btai/Ops/p0-geo-enforce-stale-catalog-2026-08-11.md`

## 一句話
切 `GEO_ROUTING_MODE=enforce`（v1.10.0）後，asia 用戶 quote 官方 text crews 全失敗 `WORKER_GEO_UNAVAILABLE`——因為 **production D1 已發布 catalog（lane=production，2026-08-03）唔包含 `writer.mid.deepseek-v4-flash`**（geo work 加嘅 asia-safe 文字 worker）。Enforce 下 Gemini 被 ban，但 live catalog 冇 same-class replacement → error。已**rollback 去 shadow（v1.10.1）**恢復服務。

## 點解 shadow 之前冇事
shadow = `geo.apply=false`，唔做 filter／remap，官方 crews 照舊用 Gemini 照跑。enforce 先 trigger geo path → 暴露 catalog 未重發布。

## 證據
- v1.10.0（enforce）production-crew-smoke：**0/3** 失敗，全 `WORKER_GEO_UNAVAILABLE`（step containing writer.mid.gemini）。
- D1 `catalog_documents` lane=production：`updated_at=2026-08-03`；json_each workers 只搵到 `writer.mid.gemini-3.5-flash-lite`，**無** `writer.mid.deepseek-v4-flash`。
- helper `candidatePool`（geo/remap.ts）要同 capability class + runtime_ready + geo-eligible → 淨得 Gemini，搵唔到 replacement → null。
- v1.10.1（shadow）production-crew-smoke（2 text packs）：**2/2 succeeded**，服務恢復。

## 處理
| 動作 | 版本 | 狀態 |
|------|------|------|
| 企 enforce + release | v1.10.0 | ⚠️ 撤回 |
| **Rollback → shadow + release** | v1.10.1 | ✅ live |
| smoke 驗證恢復 | — | ✅ 2/2 |

## Proper fix（未做，需 Owner／admin）
Root cause = **stale catalog**，唔係 enforce flag 本身。要：
1. Admin 重發布 catalog：`POST /v1/admin/catalog/reload-draft-from-seed`（draft=current seed，含 DeepSeek writer）→ `POST /v1/admin/catalog/publish`（published=draft）。
2. 驗證 D1 有 `writer.mid.deepseek-v4-flash`（runtime_ready=1、geo_profile asia-safe）。
3. 重跑 `geo-enforce-smoke.mts`（asia no-Gemini）**＋** `production-crew-smoke.mts`（官方 crews 3/3）。
4. 通過後先再切 `enforce`（新 version），再 full smoke。

## 教訓
- Enforce 前必須確認 **production D1 catalog 已涵蓋全部 asia-safe replacement workers**（seed 同 D1 can diverge）。
- Geo 切 enforce 唔可以淨跑 geo smoke——一定要連官方 crews quote smoke 一齊跑先放行。
- `plan/worker-catalog.json`（seed）≠ D1 published catalog；後者要先 publish 先更新。

## 目前 production 狀態
- **v1.10.1，`GEO_ROUTING_MODE=shadow`**——geo block 未生效（同 pre-fix），官方 crews 正常。
- Bernard 要求「Asia 用 DeepSeek」尚未真正生效，待 catalog 重發布後先可再切 enforce。
