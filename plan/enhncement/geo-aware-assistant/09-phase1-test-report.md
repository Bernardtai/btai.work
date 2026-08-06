# 09 — Phase 1 測試報告

> **日期**：2026-08-04  
> **政策**：`asia_default_capability_closed`（見 `08`）  
> **Flag**：`GEO_ROUTING_MODE` 預設 `shadow`；測試以 `enforce` mock  
> **範圍**：unit／integration（mock `request.cf.country`）；**未**要求用戶開 VPN

---

## 1. 指令與結果摘要

```bash
npx vitest run \
  worker/src/geo \
  worker/src/planner/worker-context.test.ts \
  worker/src/execute/execute.test.ts \
  worker/src/pricing/my-crew-quote.test.ts \
  worker/src/quotes/quotes.test.ts \
  worker/src/tasks/my-crew-quote-task.test.ts \
  worker/src/orchestration-integration.test.ts
```

| 套件 | 結果 |
|------|------|
| `geo/geo-policy.test.ts` + planner／execute／quote／orchestration | **全部通過**（57+ 相關測試） |

---

## 2. 測試矩陣（mock country）

| Mock country | Market tier | 預期 | 結果 |
|--------------|-------------|------|------|
| `null`／缺 | `asia_primary` | Planner／resolve **非** unrestricted；Gemini 剔除 | ✅ PASS |
| `XX`／`T1` | `asia_primary` | 同 unknown | ✅ PASS |
| `HK` | `asia_primary` | DeepSeek 保留；Gemini writer／senior 剔除 | ✅ PASS |
| `TW` | `asia_primary` | Gemini denied | ✅ PASS |
| `US` | `other_known` | Phase 1 seed **允許** Gemini（無 asia denylist） | ✅ PASS |
| shadow + `HK` | `asia_primary` | **不**套用過濾（apply=false） | ✅ PASS |
| enforce + My Crew 含 Gemini | — | `WORKER_GEO_UNAVAILABLE` | ✅ PASS |
| region-403 Lane B | — | **不**呼叫跨 logical DeepSeek／Kimi；`WORKER_GEO_UNAVAILABLE` + `NEEDS_REQUOTE` | ✅ PASS |
| 同模型雙 binding，primary 403 | — | 試下一 binding 成功 | ✅ PASS |

---

## 3. VPN／Live 清單（**目前不需要**）

Mocks 已覆蓋 Phase 1 成功標準。若之後要驗證 production `request.cf.country` 與 OpenRouter 真實 403：

| 何時請用戶開 VPN | 驗證什麼 |
|------------------|----------|
| 連 **US** | CF country=`US` → Gemini 仍可進 Planner（other_known）；對照 HK |
| 連 **JP**（可選） | 仍為 `asia_primary`；Gemini 應被 enforce 擋下 |
| **現在** | **不需要開 VPN** — mocks sufficient for now |

請在切 `GEO_ROUTING_MODE=enforce` 上 staging／production 前再跑一輪 live。

---

## 4. 已知缺口（Phase 2+）

- Gate B 仍為核准 stub（非自動化 account／egress）
- Official Crew Quote 路徑尚未逐 crew 套 geo filter（My Crew／Planner 已接）
- 完整 capability class 欄位／signed policy_decision_id／OpenRouter contract routing
- Frontend i18n 對 `WORKER_GEO_UNAVAILABLE` 的三語文案映射
- Admin policy 編輯 UI

---

## 5. 如何本地 enforce 試跑

```bash
# wrangler / .dev.vars
GEO_ROUTING_MODE=enforce
```

測試注入：`geoContextFromMockCountry('HK', 'enforce')` 或 request header `CF-IPCountry: HK`（僅 cf 缺時 fallback）。
