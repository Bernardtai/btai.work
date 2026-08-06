# 實作計畫：Worker 地區／國家可用性（geo availability）

> **✅ 已裁決／SSOT（2026-08-04）**：[`plan/enhncement/geo-aware-assistant/08-decision-fail-policy-and-flows.md`](../plan/enhncement/geo-aware-assistant/08-decision-fail-policy-and-flows.md)  
> 主政策：**`asia_default_capability_closed`**（unknown → `asia_primary`；Quote 後 capability-closed）。本檔「MVP fail-open」**不再**為產品預設。  
> 相關拆分／驗證：[`plan/enhncement/geo-aware-assistant/README.md`](../plan/enhncement/geo-aware-assistant/README.md)  
> 終態原稿：[`plan/enhncement/geo-aware-assistant-worker-routing-plan.md`](../plan/enhncement/geo-aware-assistant-worker-routing-plan.md)。

> **狀態**：計畫 only（**不實作**產品 code；本檔為早期簡化草案，**部分條款已 superseded**）  
> **建立**：2026-07-30  
> **觸發**：部分 provider 模型在特定地區不可用（例 OpenRouter Gemini → HTTP 403 `"not available in your region"`）；目前僅有 `runtime_ready` 閘門，無法在 Planner／建 Crew／Quote 前主動排除。  
> **關聯**：`CONTEXT.md` Worker 執行閘門；`plan/worker-catalog.schema.md`；`listPlannerWorkerContext`；`isRuntimeReadyWorker`；`/v1/bootstrap`；Lane B region-fallback（`execute/dispatch.ts`，**反應式**備援，非本計畫的主動政策）。  
> **並行注意**：另有 agent 可能在修 chat run／result／download — **本檔只加文件，不碰 execute／Chat UI 產品碼**。

---

## Recommended default（⚠️ 已被 `08` 取代）

| 決策 | 本檔舊建議 | **現行裁決（`08`）** |
|------|------------|----------------------|
| 缺 header | Fail-**open**（視為 unrestricted） | **unknown → `asia_primary`**（非 unrestricted 全集） |
| Policy 形狀 | denylist-first、route 繼承 | 方向可沿用；掛點朝 binding SSOT |
| Quote 後 | （本檔未嚴格） | **Capability-closed／同 logical model only** |

其餘章節仍可作 P0 checklist 參考（接線點、bootstrap 快照形狀），但 **fail-open 列已作廢**。

<details>
<summary>以下為歷史草稿原文（保留供對照）</summary>

## Recommended default（意見鎖定）— 歷史

| 決策 | 建議 | 理由 |
|------|------|------|
| Policy 形狀預設 | **`unrestricted`**；有限制時優先 **denylist**（ISO country） | 多數 Worker／地區可用；Gemini 等「少數地區封鎖」用 denylist 維護成本最低。僅在「只准少數國家」時改 **allowlist**。 |
| 政策掛點 | **`model_routes[].geo_policy` 為權威**；Worker **繼承** route；Worker 可選 override | 同 logical model 多 Worker 共用一條政策；避免每位員工重複貼碼。 |
| 執行真相 | **每請求**依 Cloudflare `CF-IPCountry`／`request.cf.country` **即時計算** | VPN／旅行／代理會變；登入快照不可當執行閘門。 |
| Login／bootstrap | 可選 **`unavailable_worker_refs[]` 快照**（UX badge／palette 灰掉） | 只存 opaque `wkr_*` + 當次 `country`；**不**當 Quote／Task 權威。 |
| 缺 header | Fail-**open**（視為 unrestricted）於 MVP；記錄 telemetry | ~~本機／測試／部分 Desktop 路徑可能無 CF country；勿鎖死全部用戶。~~ → 改見 `08` Asia-default |

**一句話（歷史）**：denylist＋route 繼承＋per-request 強制；bootstrap 只給 UX 快照。

</details>

---

## 1. Problem statement

### 今天

Planner／My Crew 可見與可執行條件（`CONTEXT.md`）：

```
active ∧ runtime_ready ∧ published ∧ ¬draft
```

實作錨點：

| 閘門 | 位置 | 行為 |
|------|------|------|
| `isRuntimeReadyWorker` | `worker/src/catalog/resolve-worker-ref.ts` | `enabled`／`status`／`visibility`／**`runtime_ready === true`**；`executable` **單獨不足** |
| Planner allowlist | `listPlannerWorkerContext` | 僅上述＋略過 `internal` |
| My Crew create／PATCH | `assertValidMyCrewSteps` → `resolveMyCrewStepsForExecution` | 同上 |
| Quote | `my-crew-quote.ts` | 同上 |
| Consumer Markets／Edit palette | `GET /v1/workers` → `isPublicWorker` | **`executable`** 投影；**不**要求 `runtime_ready`（與 Planner 閘門不一致，已知張力） |
| Bootstrap | `buildBootstrap` | user／wallet／preferences／crews／`my_crews`；**無** worker 可用性／地區欄位 |

### 缺口

- Provider 在 **執行時** 才回 403 region（已見 Gemini writer）；Lane B 有 **反應式** cross-model fallback，但：
  - Planner 仍可能把 **geo-blocked** Worker 排進 `crew_plan`
  - 用戶可能建／存含該 Worker 的 My Crew，Quote 通過，Task 中段失敗
  - Edit Crew palette 仍可能列出該 Worker
- **無** catalog 層 geo 政策；**無** login／request 的 country 感知
- `Accept-Language`／用戶 `locale`（en／zh-TW／zh-CN）= **i18n**，**不是**地理位置（禁止當成地區閘門）
- 程式庫內 **尚無** `CF-IPCountry`／Turnstile 用於 geo（Turnstile 若存在屬 bot，非地區）

### 目標

在 **建立 Crew／Planner／Quote／Task** 前，依用戶請求來源國，只暴露與允許 **geo-available ∩ runtime_ready** 的 Worker；用戶文案維持 Role-forward（永不 model ID）。

---

## 2. Data model

### 2.1 `geo_policy`（建議形狀）

掛在 **`model_routes`**（權威）；Worker **可選**同形 override（少數特例）。

```json
"geo_policy": {
  "mode": "unrestricted" | "allowlist" | "denylist",
  "regions": ["US", "TW", "JP"],
  "notes": "optional admin-only string"
}
```

| 欄位 | 規則 |
|------|------|
| `mode` | 缺省／省略 = **`unrestricted`**（見 §7） |
| `regions` | **ISO 3166-1 alpha-2** 大寫（`TW`、`CN`、`US`、`HK`…）。Cloudflare `XX`（未知）**不**匹配任何 allow／deny 條目 → 走缺省行為（MVP fail-open） |
| `notes` | 僅 Admin／內部；永不進 consumer／Planner LLM context |

**語意：**

- `unrestricted`：忽略 `regions`
- `allowlist`：country ∈ `regions` 才可用
- `denylist`：country ∈ `regions` 則不可用

### 2.2 Provider-level matrix（P2；非 P0 必做）

可選頂層：

```json
"provider_geo_defaults": {
  "openrouter": { "mode": "unrestricted", "regions": [] },
  "runware": { "mode": "unrestricted", "regions": [] }
}
```

解析順序（P0 可只做 1–2）：

1. Worker `geo_policy`（若有）  
2. 否則 `model_routes[worker.model_route].geo_policy`  
3. 否則（P2）primary binding provider default  
4. 否則 **unrestricted**

**Binding 級 geo（可選、後置）**：同一 logical model 多 binding 時，執行層可先濾掉該國不可用的 binding，再 fallback — 與現有 Lane B region-fallback **互補**（政策主動 vs 403 反應）。P0 **不**要求 binding 級政策；Worker／route 整顆不可用即可。

### 2.3 Catalog schema 變更（additive）

| 位置 | 變更 |
|------|------|
| `plan/worker-catalog.schema.md` | 記錄 `geo_policy`；遷移 checklist 加一項 |
| `worker/src/catalog/document-types.ts` | `CatalogModelRoute.geo_policy?`；`CatalogWorker.geo_policy?` |
| Seed JSON | P0：僅對已知封鎖模型加 denylist（例 Gemini routes）；其餘省略 = unrestricted |
| Publish 驗證 | `mode` enum；`regions` 皆為 2 字母大寫；draft 可暫存無效，**publish 時 fail** |

### 2.4 Admin：如何編輯；draft vs active

| 項目 | 行為 |
|------|------|
| 寫入路徑 | 既有 Catalog 深模組：Admin PATCH Worker／Model route → **draft** document；**publish** 後 consumer／Planner 才看見 |
| UI（P1） | Model route 編輯區：`mode` select + regions multi／CSV（ISO）。Worker 詳情顯示「繼承自 route」＋可選 override toggle |
| `runtime_ready` 關係 | **正交**：`runtime_ready` = 平台執行誠實度；`geo_policy` = 地區合規／供應商限制。兩者皆須通過才進 allowlist |
| `draft`／`disabled` | 既有 status 閘門不變；geo 不取代 draft |
| 不在 P0 | Admin UI — 可用 seed JSON／手動 draft PATCH API 先落地政策 |

### 2.5 輔助純函式（建議模組）

`worker/src/catalog/geo-availability.ts`（名稱可調）：

```ts
isGeoAvailable(policy | undefined, country: string | null): boolean
effectiveGeoPolicy(worker, modelRoute): GeoPolicy
filterWorkersByGeo(workers, country): CatalogWorker[]
```

Planner／validate／quote／bootstrap **共用**；禁止各處複製 if。

---

## 3. Login-time recording

### 3.1 如何偵測位置

| 來源 | 用途 | 可用？ |
|------|------|--------|
| Cloudflare `request.cf.country` 或 header `CF-IPCountry` | 執行與 bootstrap 的 country | ✅ **權威** |
| `Accept-Language`／`studio_profiles.locale` | i18n only | ❌ **禁止**當地區 |
| 瀏覽器 Geolocation API | 需權限、城市級 | ❌ non-goal |
| Turnstile | Bot | ❌ 非 geo |
| 用戶自選「我在某國」 | 可作弊 | ❌ MVP 不做 |

Workers／Hono：從 `c.req.raw.cf?.country` 或 `CF-IPCountry` 讀取；正規化大寫；空／`XX` → `null`。

### 3.2 存什麼

**執行路徑（權威）**：不持久化政策結果；每次 Planner／CRUD／Quote／Task **重算**。

**Bootstrap／UX（可選快照）**：

```ts
// BootstrapSnapshot 擴充（additive）
geo?: {
  country: string | null;           // ISO or null
  unavailable_worker_refs: string[]; // opaque wkr_* only
  // 或 available_worker_refs — 見下
  catalog_version: string;          // 與快照一致
  computed_at: string;              // ISO time
}
```

| 存 available vs unavailable | 建議 |
|-----------------------------|------|
| **`unavailable_worker_refs[]`** | 名單通常較短（多數 unrestricted）；payload 小 |
| `available_worker_refs[]` | 當 denylist 很少、allowlist 很少時亦可；若 available ≈ 全集則浪費 |

**隱私**：只保留 **country code**（+ opaque refs）；**不**存 IP、城市、緯經度、ASN。不寫入長期 `users` 列亦可（快照僅在 bootstrap response；若要 debug 可選 session 級短 TTL KV，P0 可不做）。

### 3.3 「登入時記錄」產品語意

用戶口語「login 時記錄」對齊實作為：

1. **OAuth callback 成功後首次** `/v1/bootstrap`（及後續 focus refresh bootstrap）帶上 `geo` 快照  
2. **不**在 Google profile 寫死「用戶國籍」  
3. 之後每次敏感 API **仍**讀當次 request 的 CF country（防快照過期／換地）

若 Desktop／本機無 CF：`country: null` → fail-open；UI 可不顯示「地區不可用」badge。

---

## 4. Enforcement points（必須全部接上）

統一謂詞（概念）：

```
usable(worker, country) =
  isRuntimeReadyWorker(worker)
  ∧ isGeoAvailable(effectiveGeoPolicy(worker), country)
  ∧ visibility 允許（Planner 略 internal；consumer 略 internal/hidden）
```

| # | 表面 | 檔案／錨點（現況） | P0 行為 |
|---|------|-------------------|---------|
| 1 | **Planner allowlist** | `listPlannerWorkerContext` | 接受 `country`（或從 request 注入）；只輸出 `usable`；DeepSeek 只能看到交集 |
| 2 | **Deterministic draft／build-crew** | `deterministic-draft.ts`；`chats/service.ts` build 路徑 | 與 Planner 同一 allowlist；缺 geo-available PDF／I2V 角色 → `capability_gap`（非硬塞 blocked worker） |
| 3 | **My Crew create／PATCH** | `assertValidMyCrewSteps`／`crews/service.ts` | 驗證時帶 country；geo-blocked `worker_ref` → `VALIDATION_ERROR`（穩定 code，例 `WORKER_GEO_UNAVAILABLE`） |
| 4 | **Quote** | `resolveMyCrewStepsForExecution`／quote routes | 同上；**永不**信任 client 宣稱的 available 列表 |
| 5 | **Task execute** | Task 建立／step dispatch 前 | Server 再驗；即使舊 My Crew 含現已 geo-blocked step → fail-closed（明確錯誤；可提示編輯 Crew）。**不**依賴 client |
| 6 | **Edit Crew palette** | `GET /v1/workers`（+ 前端 `CrewBuildSheet`） | 依 country 過濾或標記不可選；bootstrap `unavailable_worker_refs` 可先灰掉，**最終以 GET 為準** |
| 7 | **Official Crew Execute**（若 step 綁定 geo-blocked model） | Quote／Task 同路徑 | 官方 Crew 若整條不可用 → 該國隱藏或 Quote 失敗；避免半套成功（與現有 region-fallback 策略需產品裁定：P0 建議 **官方樣本** 可暫留 Lane B fallback，**My Crew／Planner** 走主動 geo 閘） |

**明確非信任面**：前端隱藏、bootstrap 快照、Planner 私訊 — 皆可繞過；**只有** server 4–5 是扣 Credits／打 provider 的硬閘。

### 與 Lane B region-fallback 的邊界

| 機制 | 時機 | 本計畫 |
|------|------|--------|
| `geo_policy` 過濾 | 計劃／建 Crew／Quote **之前** | ✅ 本檔 |
| `isOpenRouterRegionBlockedError` + `LANE_B_REGION_FALLBACK_MODELS` | 執行中 403 後 | 並行／已有；**勿在本計畫改 dispatch**（避免與 chat-run agent 衝突）。文件上註記：P0 主動排除後，403 fallback 變長尾備援 |

---

## 5. UX

### 5.1 Grill／`capability_gap`

當用戶需求**只有** geo-blocked Worker 能做（該國 allowlist 無替代角色）：

- Planner 回 `capability_gap`（既有 kind）
- **文案 Role-forward**：用職稱／職級／能力（「目前無法安排可用的動畫師完成短片」），**禁止** model ID、provider、國家碼堆砌給終端用戶（內部 log 可打 `country` + worker id）
- Grill 可建議：換產出形式、或「目前地區無法使用此類員工」——語氣工作室化，非法規警告牆

### 5.2 Edit Crew／My Crew

- 不可用員工：不列入可選，或列為 disabled + 短說明（「此地區暫不可用」）
- 已存 Crew 含不可用 step：開啟編輯時標紅；Quote／Run 按鈕 disable 並說明需替換員工

### 5.3 Bootstrap badge（可選 P0）

`unavailable_worker_refs` 供 UI 預先標記；**每次**打開 palette 仍應打 `GET /workers`（帶 cookie；server 讀 CF）。

---

## 6. Phased rollout

### P0 — Schema + filter + bootstrap + Planner 交集

1. 文件：`worker-catalog.schema.md` + 本計畫；`document-types` 加可選 `geo_policy`  
2. `geo-availability` 純函式 + unit tests（mock country）  
3. Seed：對已知封鎖 logical models（例 Gemini Flash Lite routes）設 `denylist`（依實測國家列表；**需營運確認**初值，可先 `["CN"]` 或空等確認）  
4. `listPlannerWorkerContext(db, { environment, country })`  
5. Chats／deterministic-draft 傳 country  
6. My Crew validate + Quote + Task 建立路徑傳 country  
7. `buildBootstrap`／`GET /bootstrap` 加 `geo` 快照（`unavailable_worker_refs`）  
8. `GET /v1/workers` 依 country 過濾（或回 `geo_available: false` — 偏好 **直接不列出** 以免選到）  
9. **不**改 Admin UI；**不**改 Lane B dispatch（並行 agent）

**P0 DoD**：同用戶 mock `CF-IPCountry=XX` vs 封鎖國，Planner allowlist 長度與 build-crew／validate 結果可測且穩定。

### P1 — Admin UI

- Model route／Worker 詳情編輯 `geo_policy`
- 列表欄：Geo（Unrestricted／Allow N／Deny N）
- Publish 驗證錯誤訊息 zh-TW
- 預覽：「以國家 TW 模擬」按鈕（Admin only）

### P2 — Provider matrix／webhook／定期刷新

- `provider_geo_defaults` + 可選 binding 級政策  
- 定期 job／webhook 自 provider 文件或錯誤 telemetry 建議 denylist 更新（**人工 publish**，不自動改 production 政策）  
- 可選：執行 403 region → 結構化 metrics（country、route、worker）供營運補政策  
- Desktop／無 CF 路徑的產品決策（fail-open vs 用戶自報 — 仍建議不做自報）

---

## 7. Defaults（無政策時）

| 情況 | 行為 |
|------|------|
| Worker／route **皆無** `geo_policy` | **`unrestricted`** |
| 僅 route 有 | Worker **繼承** route |
| Worker 有 override | 以 Worker 為準 |
| Provider default（P2） | 僅當 route／worker 皆無時 |

**文件選擇（鎖定）**：採 **「無政策 = unrestricted」**，而非「無政策 = 繼承未知 provider deny」。理由：避免 seed 未標的 Day-1 Worker 被誤殺；封鎖模型採 **顯式 denylist**。

本地工具（`document_assembler`／`video_processor` 等 `local_tool`）：預設 unrestricted（無第三方地區條款）。

---

## 8. Test plan

### Unit（必做）

| Case | 輸入 | 期望 |
|------|------|------|
| unrestricted + any country | policy omit／unrestricted | available |
| denylist hit | denylist `["CN"]`, country `CN` | unavailable |
| denylist miss | same, country `TW` | available |
| allowlist hit／miss | allowlist `["US"]` | 僅 US |
| null／`XX` country | MVP | available（fail-open） |
| inherit route | worker 無、route denylist | 跟 route |
| worker override | worker allowlist 蓋 route | 跟 worker |
| `isRuntimeReadyWorker` false | 任意 geo | 仍不可用（交集） |

Mock：`listPlannerWorkerContext`／`assertValidMyCrewSteps`／quote 測試注入 `country`；HTTP 測試設 header `CF-IPCountry`。

### Integration（建議）

- Bootstrap：`geo.country` + `unavailable_worker_refs` 含 opaque ref（對照 seed denylist）  
- Build-crew：封鎖國 + 僅 Gemini writer ready → `capability_gap` 或改走 DeepSeek allowlist 路徑（依 seed）  
- Create My Crew with blocked ref → 4xx + `WORKER_GEO_UNAVAILABLE`  
- **不**在本計畫強制改 live OpenRouter 403 測試（屬 execute 軌）

### 手動

- Wrangler／自訂 header 模擬 `TW` vs `CN`  
- 確認 UI 無 model ID 外洩

---

## 9. Non-goals

- VPN／proxy／Tor 偵測與懲罰  
- 城市、郵遞區、GPS、時區推斷國界  
- 用 `Accept-Language`／locale 當地區  
- 用戶自選國籍覆寫 CF（防滥用；MVP 不做）  
- 自動依 403 改寫 published catalog（僅 P2 建議＋人工）  
- 法遵長文／年齡門／出口管制全文（本檔僅供應商地區可用性）  
- 改寫 Lane B fallback 或 chat result／download UI（並行 agent）  
- IP 長期存檔或販售

---

## 10. 實作順序建議（工程 checklist）

1. [ ] Schema 文件 + types + `geo-availability.ts` + tests  
2. [ ] Seed 顯式 denylist（營運確認國家列表）  
3. [ ] 請求輔助：`getRequestCountry(c)`  
4. [ ] Planner → chats／deterministic-draft  
5. [ ] crews validate + my-crew-quote + task create gate  
6. [ ] `GET /workers` + bootstrap `geo`  
7. [ ] Consumer palette 接 bootstrap／list（小改 UI，可另 issue）  
8. [ ] P1 Admin UI  
9. [ ] P2 matrix／telemetry  

---

## 11. Open questions（需營運／產品短答）

1. Gemini（及其他）denylist 初值國家集合？以 OpenRouter／Google 文件為準還是以我們實測 403 為準？  
2. 官方雪景／PDF Crew 在封鎖國：整頁隱藏、Quote 失敗、或保留執行期 fallback？  
3. Desktop（Tauri）無 CF country：維持 fail-open 是否可接受至 P2？  
4. `GET /workers`：直接隱藏 vs `geo_available: false` 可見不可選？

---

## 12. 參考錨點（codebase）

| 主題 | 路徑 |
|------|------|
| 執行閘門敘事 | `CONTEXT.md`（Worker 執行閘門；Assistant allowlist） |
| Catalog schema | `plan/worker-catalog.schema.md` |
| Ready 閘門 | `worker/src/catalog/resolve-worker-ref.ts` → `isRuntimeReadyWorker` |
| Planner | `worker/src/planner/worker-context.ts` → `listPlannerWorkerContext` |
| My Crew 驗證 | `worker/src/crews/validate-steps.ts` |
| Quote | `worker/src/pricing/my-crew-quote.ts` |
| Bootstrap | `worker/src/sync/service.ts` → `buildBootstrap`；`sync/routes.ts` `GET /bootstrap` |
| Public workers | `worker/src/catalog/projection.ts` → `isPublicWorker`；`catalog/routes.ts` |
| Region 403 fallback（並行） | `worker/src/execute/dispatch.ts`；`tasks/plan-chat-run-result-download.md` |
| Admin Worker 表單（尚無 geo） | `apps/admin/src/pages/WorkerDetailPage.tsx` |
