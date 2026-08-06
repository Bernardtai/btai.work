# ADR-0015：Geo-aware Assistant／Worker 路由（Asia-default × Capability-closed）

狀態：proposed  
日期：2026-08-04  
補充：Fallback 不變式見 ADR-0008；Credits／Quote 見 ADR-0004

## 背景

部分 OpenRouter／provider 模型在特定地區回 region-403（例 Gemini）。既有路徑僅有 `runtime_ready` 閘門，Planner／My Crew／Quote 仍可能排出之後會失敗的 Worker；Lane B 又以 `LANE_B_REGION_FALLBACK_MODELS` **跨 logical model** 靜默改打 DeepSeek／Kimi，違反 ADR-0008 與 CONTEXT「無 silent paid recovery」。

缺 `request.cf.country`（本機、Desktop、Tor／`XX`）在 Asia-first 產品上很常見：純 fail-open（unrestricted）會誤放行 Western-only 模型；純 fail-closed（僅 `isGlobalOnlyEligible`）在 `all_location_guaranteed = ∅` 時幾乎拒服。

決策全文：`plan/enhncement/geo-aware-assistant/08-decision-fail-policy-and-flows.md`。

## 決策

### 1. 主政策名：`asia_default_capability_closed`

| 層 | 行為 |
|----|------|
| 缺／不可信地區訊號 | 正規化為 `unknown` → 市場檔 **`asia_primary`**（Asia-safe allow profile） |
| 國家已知 | 雙 gate（產品 country policy ∧ provider account／egress stub）過濾 |
| 無合法路徑 | 明示 `WORKER_GEO_UNAVAILABLE`／capability gap；**禁止**跨能力類別靜默替換 |
| Quote 後 | **僅**同 logical model 的下一 binding；否則 fail + `NEEDS_REQUOTE` |

### 2. Country 訊號

- 權威：server `request.cf.country`（測試可 mock）。
- 空／`XX`／`T1`／非 ISO alpha-2 → `unknown` + provenance。
- **禁止**以 `Accept-Language`、locale、用戶自報國籍當 eligibility。
- **不**永久存 country profile。

### 3. 雙 gate（AND）

- **Gate A**：product country／market-tier policy（Phase 1：`asia_primary` denylist 含 Gemini 系）。
- **Gate B**：provider account／egress（Phase 1：**手動核准 stub**，預設通過）。
- CF country **不是** ToS／egress 合法證明。

### 4. 共用 filter

同一 resolver 服務：

- Planner allowlist（`listPlannerWorkerContext`）
- My Crew validate（`assertValidMyCrewSteps`）
- Quote preflight（`resolveMyCrewStepsForExecution`／`createQuote`）

### 5. Runtime fallback

- **移除**跨 logical-model region-403 fallback（舊 `LANE_B_REGION_FALLBACK_MODELS`）。
- 保留同模型不同 provider binding 順序嘗試（ADR-0008）。
- 全敗且為 region-block → `WORKER_GEO_UNAVAILABLE` + `NEEDS_REQUOTE` details。

### 6. Feature flag

| Flag | 值 | 含義 |
|------|-----|------|
| `GEO_ROUTING_MODE` | `off`／`shadow`／`enforce` | allowlist 是否影響生產決策 |

Unset 預設 **`shadow`**（只計算／不改變 consumer；safer）。設 `enforce` 才套用過濾。跨模型 region fallback **不受**此 flag 回滾保護——已永久移除。

### 7. 非目標（本 ADR 明確不做）

- 完整 ACR／CompositionEngine／Auto Router／URL adapter
- 全 official × 國家 matrix／`all_location_guaranteed` 產品化
- 以 `isGlobalOnlyEligible` 作為 **唯一** unknown 出口
- 永久儲存用戶 country profile
- US relay／VPN 規避 provider 限制

## 後果

- 新增 `worker/src/geo/`（normalize、market tier、seed policy、filter、location-context）。
- Env：`GEO_ROUTING_MODE`（wrangler 預設 `shadow`）。
- CONTEXT／ADR-0008 對齊：無跨模型 silent paid recovery；unknown 走 asia_primary。
- Assistant 平台鏈維持 DeepSeek OpenRouter → Runware（CONTEXT）；不受 Gemini denylist 影響。
- Shadow→enforce 需 Owner／QA 驗收後切換 production。

## 相關

- `plan/enhncement/geo-aware-assistant/08-decision-fail-policy-and-flows.md`
- ADR-0008（同 logical model binding fallback）
- `CONTEXT.md` Worker 執行閘門／Assistant
- `worker/src/geo/`、`worker/src/execute/dispatch.ts`、`worker/src/planner/worker-context.ts`
