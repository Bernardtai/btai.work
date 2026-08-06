# 13 — Crew 建立／使用在 Geo 邏輯下的產品與工程計畫

> **狀態**：產品／工程計畫（本 session；**不**改 production code）  
> **日期**：2026-08-04  
> **範圍**：HK 優先驗收；VPN／US／JP 下一 session  
> **政策 SSOT**：[`08-decision-fail-policy-and-flows.md`](./08-decision-fail-policy-and-flows.md)（`asia_default_capability_closed`）  
> **現況真相**：[`10`](./10-fallback-and-worker-geo-profile-clarification.md)、[`11`](./11-phase1b-suggest-and-asia-writers.md)、ADR-0015、ADR-0008、`CONTEXT.md`  
> **實作座標**：Sibling 實作於 `12-*`（若存在）＋ `worker/src/geo/`／Quote／Crew；本檔為「怎樣才算 solid HK」的验收與架構契約

---

## 0. 一句話

**建立或使用任何 Crew（My／Official／他人 public）時**：依當次 geo 過濾 Worker；缺路徑則在 **Quote 前** 以同 capability class 的可用等效 Worker **重掛（remap）並重計價**；無等效則明示錯誤；**Quote 後禁止**跨模型靜默替換。

---

## 1. 產品規則（白話 Traditional Chinese）

| # | 規則 | 說明 |
|---|------|------|
| R1 | **知道地區 → 過濾** | 可信 `request.cf.country` → 對應該國／市場檔；不符合的 Worker／binding 不得進 palette、不得進存檔、不得進 Quote。 |
| R2 | **不知道 → 當 Asia** | 缺 header／`XX`／不可信 → `unknown` → 市場檔 **`asia_primary`**（與已知 HK／TW 同檔）。**不是**「全開」，也**不是**「什麼都不能做」。 |
| R3 | **同能力才可換** | 被擋時只能換成 **同一 capability class** 的可用 Worker（例：作家 Gemini → 作家 DeepSeek；多模態缺鏈 → Minimax 等 **同 class** 候選）。不可文字↔生圖↔影片靜默互換。 |
| R4 | **沒路就報錯** | 該 class 沒有任何 geo-eligible ∧ runtime_ready 路徑 → `WORKER_GEO_UNAVAILABLE`／`visible_unavailable`；**不**假裝成功、**不**扣款執行。 |
| R5 | **報價後不准偷偷換模型** | Quote 凍結後：僅同 **logical model** 的下一 binding（ADR-0008）；region-403 → fail + `NEEDS_REQUOTE`。禁止 post-quote silent cross-model。 |
| R6 | **Remap 時機** | Official／他人 public／My Crew：**只在 Quote 前**（含 browse 預覽、validate、createQuote preflight）做等效替換；替換後 **必須重計價** 再 Reserve。 |
| R7 | **用戶可見語意** | 永遠 Role-forward（職級／角色名）；不暴露 model ID。Remap 成功時可提示「已改用此區可用的同等角色」；失敗時附 `suggested_worker_refs`（若有）。 |
| R8 | **本 session 重點** | **HK（含 unknown→asia）** 先做 solid；US／JP VPN 實測屬下一 session。 |

---

## 2. 與 Phase 1／1b 的差距（誠實基線）

| 能力 | Phase 1／1b 現況 | 「Solid HK Crew 建立」還缺 |
|------|------------------|---------------------------|
| unknown → `asia_primary` | ✅ normalize 永遠如此 | — |
| enforce 擋 Gemini（asia） | ✅ My Crew／Planner | Official Quote **未**套 geo（`createQuote` official 分支直算價） |
| Asia-safe writer | ✅ `writer.mid.deepseek-v4-flash` | Official recipe 多仍硬綁 Gemini writer |
| Deny 附 suggest | ✅ `suggested_worker_refs` | **不**自動 remap；前端一鍵套用未做 |
| Quote 後跨模型 | ✅ 已禁止 | 維持 |
| Per-worker geo profile | ❌ seed denylist + substring | 需 catalog 顯式 profile（本檔 §5） |
| Multimedia → Minimax | ❌ 無系統化 class 矩陣 | 需 replacement policy（本檔 §4） |
| 他人 public Crew | 列表有；Quote 走 My Crew owner 路徑或來源 id | 使用他人 public 時須同一套 geo＋remap |
| `GEO_ROUTING_MODE` 預設 | `shadow`（不過濾） | Solid HK 驗收須 **enforce**（至少 staging） |

**結論**：Phase 1／1b **不足以**宣稱「HK 下建立／使用 Crew 已 solid」。Sibling 須依本檔補 **Official／public remount、Quote 前自動 remap（可配置）、geo profile、多模態替代鏈、HK checklist**。

---

## 3. Crew 建立／使用流程（Mermaid）

### 3.1 共用前置：地區正規化

```mermaid
flowchart TD
  A["任何 Crew 敏感請求"] --> B["讀 request.cf.country"]
  B --> C{"可信 ISO alpha-2？"}
  C -->|否 缺/XX/untrusted| D["country=unknown<br/>tier=asia_primary"]
  C -->|是| E{"市場檔"}
  E -->|HK TW JP SG …| F["tier=asia_primary"]
  E -->|US 等 other_known| G["tier=other_known<br/>（Phase1 允許 Gemini）"]
  D --> H{"GEO_ROUTING_MODE"}
  F --> H
  G --> H
  H -->|shadow/off| I["觀測 only；不改變路徑"]
  H -->|enforce| J["進入雙 gate + remap 管線"]
```

### 3.2 Create My Crew（建立／編輯自己的 Crew）

```mermaid
flowchart TD
  A["使用者選 Role／步驟<br/>或 Assistant 產出 plan"] --> B["Palette = runtime_ready<br/>∩ ¬circuit ∩ geo-eligible"]
  B --> C{"步驟皆 eligible？"}
  C -->|是| D["POST/PATCH My Crew<br/>assertValidMyCrewSteps"]
  C -->|否 且有同 class 候選| E["Quote 前 remap 建議<br/>suggested_worker_refs"]
  E --> F{"使用者／系統採用？"}
  F -->|是| G["寫入替換後 steps<br/>（仍為 My Crew 擁有）"]
  F -->|否| H["VALIDATION_ERROR<br/>WORKER_GEO_UNAVAILABLE"]
  C -->|否 且無候選| H
  D --> I["存檔成功"]
  G --> D
  I --> J["之後走 §3.5 Quote"]

  style H fill:#fce4ec
  style E fill:#fff8e1
```

**Remap 發生點**：palette 過濾（隱式）＋ validate／存檔前 suggest；**可選自動套用**僅在產品開關開啟且同 class 唯一優選時（見 §4.3）。**不**在 execute 時改 steps。

### 3.3 Use Official Crew（使用官方 Crew）

```mermaid
flowchart TD
  A["Browse Markets<br/>選 official.*"] --> B["讀 geo + enforce"]
  B --> C["展開 catalog recipe steps"]
  C --> D{"逐步 evaluateWorkerGeoEligibility"}
  D -->|全過| E["原 recipe 可 Quote"]
  D -->|有 deny| F["Pre-quote remount<br/>同 capability class"]
  F --> G{"每個 denied step<br/>有優先替代？"}
  G -->|是| H["產生 ephemeral mounted steps<br/>或 asia 變體 recipe id"]
  G -->|否| I["visible_unavailable<br/>不可 Quote"]
  H --> J["createQuote 用 mounted steps<br/>重計價 + 凍 snapshot"]
  E --> J
  J --> K["§3.5 Reserve → Execute"]

  style I fill:#fce4ec
  style F fill:#fff8e1
  style H fill:#e3f2fd
```

**關鍵缺口（現況）**：`createQuote` 在 `catalog.crews` 命中時 **跳過** `resolveMyCrewStepsForExecution`／geo。Solid HK 必須二擇一（可並行）：

| 策略 | 做法 | 何時用 |
|------|------|--------|
| **A. Catalog asia 變體** | 官方維護 `official.*` 的 asia-safe steps（或 `geo_variants.asia_primary`） | 高流量 Official；可 regression |
| **B. Quote-time remount** | Official 分支呼叫同一 resolver：deny → 依 §4 矩陣替換 → 凍結 **mounted** steps（source 仍記原 official id + `remount_policy_version`） | 通用；減少雙份 recipe 維護 |

推薦：**B 為執行期必做**；A 對「雪景等無 Gemini」與「PDF 等含 Gemini」分別標註，減少每次 remount 驚喜。

### 3.4 Use other public Crew（使用他人公開的 My Crew）

```mermaid
flowchart TD
  A["listPublicCrews / Assistant 搜尋<br/>source=user_public"] --> B["檢視 steps（Role-forward）"]
  B --> C["當次 viewer geo 過濾"]
  C --> D{"原作者 steps<br/>對 viewer 皆 eligible？"}
  D -->|是| E["以該 crew id Quote<br/>（權限：public 可讀可跑）"]
  D -->|否| F["Pre-quote remount<br/>同 class 替代"]
  F --> G{"有完整替代鏈？"}
  G -->|是| H["Quote 凍結 remounted steps<br/>標 remount_from=user_public"]
  G -->|否| I["WORKER_GEO_UNAVAILABLE<br/>+ suggestions"]
  E --> J["§3.5"]
  H --> J

  style I fill:#fce4ec
  style F fill:#fff8e1
```

**產品注意**：Remount **不改**原作者存檔；只影響 **本次 Quote snapshot**（ephemeral）。若產品要「另存為我的 Crew」，走 Create My Crew＋已 remap steps。

### 3.5 Quote → Reserve → Execute（標出 remap 邊界）

```mermaid
flowchart TD
  A["Preflight<br/>geo + runtime_ready"] --> B{"需 remap？"}
  B -->|是 Quote 前| C["同 class 替換<br/>重算 line_items / ceiling"]
  B -->|否| D["原 steps"]
  C --> E["createQuote<br/>凍 steps + binding order<br/>+ policy_decision + remount meta"]
  D --> E
  E --> F["Reserve Credits"]
  F --> G["Task execute"]
  G --> H{"provider"}
  H -->|OK| I["Capture ≤ ceiling"]
  H -->|同 logical 下一 binding| J["ADR-0008 fallback"]
  J --> H
  H -->|region-403 無同模型 binding| K["WORKER_GEO_UNAVAILABLE<br/>NEEDS_REQUOTE<br/>Release"]
  K --> L["禁止跨 logical／跨 class<br/>使用者編輯或重 Quote"]

  style C fill:#fff8e1
  style K fill:#fce4ec
  style I fill:#e8f5e9
```

| 時刻 | 可否換 Worker／logical model | 可否換 binding |
|------|------------------------------|----------------|
| Browse／palette | 隱藏 ineligible | — |
| Validate／存檔 | suggest；可選 auto-remap 寫入 My Crew | — |
| **Quote 前 remount** | ✅ 同 class＋重計價 | ✅ 過濾後 order |
| **Quote 後** | ❌ | ✅ 僅同 logical model |

---

## 4. Replacement policy（等效替換政策）

### 4.1 Capability class 定義

與現況 `capabilityClassOf` 對齊：**worker id 第一段**（`writer`／`researcher`／`animator`／…）。長期可升格為 catalog 顯式 `capability_class` 欄位（與 id 前綴雙讀）。

跨 class **禁止**靜默 remap（例：`writer` ↛ `graphic_designer`）。

### 4.2 HK／`asia_primary` 優先矩陣（產品意圖）

> 優先序：數字愈小愈優先。僅列 **Quote 前**；皆須 `runtime_ready` ∧ geo-eligible。

| Capability class | 被擋常見表面 | 優先替代（HK／asia） | 備註 |
|------------------|--------------|----------------------|------|
| `writer`（文字產出） | Gemini 系 | 1) `writer.mid.deepseek-v4-flash` | Phase 1b 已有 seed |
| `researcher` | Gemini senior | 1) 同 class DeepSeek junior／mid（若 ready） | 職級可不保證同級 |
| `planner` | Gemini assistant | 平台 Planner 已固定 DeepSeek；付費 planner Worker 同 writer 邏輯 | Assistant 平台鏈不扣 Credits |
| `developer`（含多模態文字） | Western-only／region-fragile | 1) `developer.mid.minimax-m3`（若 eligible） | 用戶所稱「multimedia→Minimax」優先落此 class |
| 影像生成 `graphic_designer` | 若未來 denylist | 同 class 其他 ready（Seedream 等 Asia-friendly） | Phase1 多未擋 |
| 影像編輯 `image_editor` | 同上 | Riverflow 等同 class | |
| 動畫／影片 `animator`／`video_generator` | 若擋 | 同 class 其他（Seedance／Kling…）**僅同 class** | 無同類 → error，不改塞 writer |
| 工具型（`text_normalizer`、`document_assembler`…） | 少 geo 問題 | 通常不 remap | 無替代 → error |

**Minimax 定位（本計畫）**：

- **不是**「所有多媒體萬能替身」。
- **是** `developer`（及未來標為 multimodal-text 的 class）在 asia 的優選 Asia-open 候選。
- 生圖／I2V **不得**因「multimedia」一詞自動改打 Minimax text。

### 4.3 優先序演算法（deterministic）

對每個 denied step：

```text
1. capability_class = class(denied)
2. candidates = workers
     WHERE class == capability_class
       AND runtime_ready ∧ ¬draft ∧ ¬hidden ∧ ¬circuit
       AND geo-eligible(tier)
3. sort by:
     a. replacement_priority[tier][class] 顯式表（seed）
     b. 同 tier 職級接近（mid→mid 優於 mid→junior）
     c. id localeCompare（穩定）
4. pick first
5. if empty → hard error（該 step 無路徑）
```

**整份 Crew**：任一步 hard error → 整次 Quote 失敗（不半套 remount 扣款）。

### 4.4 何時 error（不可 remap）

- 該 class 無任何 eligible candidate  
- Remount 後 Artifact `reads`／`writes` handoff 驗證失敗  
- 替代 Worker 缺必要 modality／config_schema 鍵（契約不相容）  
- Quote 後才發現 region-403 → **不** remap；`NEEDS_REQUOTE`  
- `GEO_ROUTING_MODE=shadow`：不強制 remap（與今日一致）；solid 驗收以 **enforce** 為準

### 4.5 Auto-remap vs suggest-only

| 模式 | 行為 | 建議預設 |
|------|------|----------|
| `suggest_only` | 回 `suggested_worker_refs`；不改 steps | My Crew 手動編輯 UX |
| `auto_remount_quote` | Official／public Quote 前自動掛最佳候選並重計價 | **Official／public 建議預設**（solid HK） |
| `auto_write_my_crew` | 存檔時寫入替代 | 預設關；需用戶確認（避免改壞私人編排） |

---

## 5. Geo profile schema 建議（對齊 Catalog SSOT）

### 5.1 原則

- **SSOT**：Catalog（seed → publish）；runtime **只讀**投影，不用 LLM 裁決。  
- Phase 1 的 substring denylist 可作 **compiler 輸入**，輸出寫回顯式欄位後，runtime 改讀欄位。  
- 不永久存用戶 country；profile 掛在 **Worker／logical model／binding**，不掛 User。

### 5.2 建議欄位（additive；可先 optional）

**A. Worker 級（用戶選 Role 的單位）**

```json
{
  "id": "writer.mid.deepseek-v4-flash",
  "capability_class": "writer",
  "geo_profile": {
    "market_tags": ["asia_primary", "china_open_friendly"],
    "default_when_unknown": "allow",
    "replacement_family": "writer.text.mid",
    "replacement_priority": { "asia_primary": 10, "other_known": 50 },
    "notes": "Asia-safe alternative to Gemini writer"
  }
}
```

**B. Logical model／binding 級（真正擋 region 的地方）**

```json
{
  "logical_model_id": "gemini-3.5-flash-lite",
  "bindings": [{
    "provider": "openrouter",
    "provider_model_id": "google/gemini-3.5-flash-lite",
    "geo_eligibility": {
      "deny_market_tiers": ["asia_primary"],
      "deny_countries": [],
      "allow_countries": [],
      "unknown_maps_to": "asia_primary"
    }
  }]
}
```

**C. 頂層 policy_registry（可選 P1）**

- `asia_primary` tier 定義、denylist 版本、`verified_at`／`expires_at`  
- Official `geo_variants` 或 remount 規則版本號（寫入 Quote snapshot）

### 5.3 與現況對照

| 現況 | 目標 |
|------|------|
| `ASIA_PRIMARY_*_DENY = gemini` substring | 編譯進 binding `deny_market_tiers` |
| 無 worker tag | `market_tags` + `replacement_priority` |
| suggest 僅同 id 前綴 | 顯式 `capability_class`＋`replacement_family` |
| Official 無變體 | `crews[].geo_variants` 或純 remount meta |

### 5.4 遷移節奏（給 Sibling）

1. **HK solid 最小**：Official Quote 走 geo＋§4 矩陣（可暫時仍用 seed-policy denylist）。  
2. **緊接**：Catalog 為 **全部 runtime_ready workers** 補 `geo_profile`（可腳本自 denylist／tags 生成 draft）。  
3. **延後**：完整 per-country matrix、`all_location_guaranteed`、Admin UI 編輯（Phase 2／ADR 後續）。

---

## 6. HK Acceptance Checklist（稱 solid 前必過）

環境：`GEO_ROUTING_MODE=enforce`；mock `CF-IPCountry: HK` 或等效 `geoContextFromMockCountry('HK','enforce')`。  
（本機缺 cf 時 unknown 亦應等同 asia——一併列為必測。）

### 6.1 訊號與政策

- [ ] `HK` → `asia_primary`；Gemini surface **deny**
- [ ] 缺／`XX` → `asia_primary`；行為與 HK 同檔
- [ ] `US` → `other_known`；Phase1 允許 Gemini（對照組，防回歸）

### 6.2 Create My Crew

- [ ] Palette／Planner **無** Gemini writer；**有** DeepSeek writer
- [ ] 存含 Gemini 的 steps → `WORKER_GEO_UNAVAILABLE` + `suggested_worker_refs` 含 DeepSeek
- [ ] 改為 DeepSeek 後存檔／Quote 成功

### 6.3 Official Crew

- [ ] 含 `writer.mid.gemini-3.5-flash-lite` 的 official（例 structured-pdf／research-brief／social-post…）在 HK：**不可**再「無 geo 直出 Quote」
- [ ] Quote 前 **auto_remount**（或 asia 變體）→ steps 為 DeepSeek writer（或同等）＋ **Credits 重算**
- [ ] 無 Gemini 的 official（例雪景 Seedance 鏈）在 HK 仍可 Quote／執行（不誤傷）
- [ ] Remount 後 snapshot 含 remount meta／policy version；Capture ≤ 新 ceiling

### 6.4 Other public Crew

- [ ] Viewer 在 HK；作者 Crew 含 Gemini → Quote 走 remount 或明確錯誤＋suggest
- [ ] Remount **不**改寫作者 DB 列

### 6.5 Quote → Reserve → Execute

- [ ] Remap **只**發生在 Quote 前
- [ ] 執行期 mock／live region-403：**不**跨 logical 換成 DeepSeek／Kimi
- [ ] 回 `WORKER_GEO_UNAVAILABLE` + `NEEDS_REQUOTE`；Release 正確

### 6.6 多模態／Minimax（HK 最小）

- [ ] 文件化：`developer` 缺鏈時優先考慮 Minimax（若 ready∧eligible）
- [ ] 生圖／影片缺鏈 **不**誤用 Minimax text；應 error 或同 class 影像／影片替代
- [ ] （若本 sprint 無 denylist 打到影像）至少有 **單元測試鎖住**「跨 class 禁止」

### 6.7 觀測與旗標

- [ ] Telemetry／log：tier、deny reason、remount from→to（無長期 raw PII country 以外必要欄）
- [ ] Production 切 enforce 前：shadow 差異報告可接受

### 6.8 回歸

- [ ] `npx vitest`：`worker/src/geo`＋quotes＋my-crew＋execute＋orchestration（延續 `10`／`11` 清單）
- [ ] 新增：Official Quote geo／remount 用例（今日缺口）

---

## 7. VPN 下一 session Checklist（US／JP，簡表）

> 本 session **不**要求 VPN；下列供下一輪。

| # | 項目 |
|---|------|
| V1 | 真實 CF country：連 **US** VPN → `other_known`；Gemini Official／My Crew 可 Quote（對照 HK） |
| V2 | 連 **JP** VPN → 仍 `asia_primary`；Gemini 擋；DeepSeek remount 與 HK 一致 |
| V3 | 同帳號 VPN 跳動：每請求重算；**舊 Quote** 不因新 country 改模型；過期／失敗走 requote |
| V4 | OpenRouter **真** region-403（若帳號 egress≠CF country）：驗證 fail-closed，無跨模型 |
| V5 | 記錄 gate B 疑慮（CF≠provider egress）；必要時手動 stub 筆記，不開 US relay |

---

## 8. Solidity criteria（何謂「做完且扎實」）

### 8.1 Done and solid（HK）

同時滿足：

1. **三條建立／使用路徑**（My／Official／他人 public）在 enforce＋HK／unknown 下行為符合 §1 規則。  
2. **Official Quote 不再旁路 geo**；需 remap 時 **自動或變體** 且重計價。  
3. **Quote 後零 silent cross-model**（已有；須保持＋測 Official 路徑）。  
4. **無路徑 → 穩定錯誤碼＋i18n 可接的 details**（含 suggestions）。  
5. **§6 checklist 全綠**（自動化為主；手動 smoke 可附）。  
6. **文件**：本檔＋README 指針；ADR-0015 若行為擴及 Official remount，補一小段「後果」。

### 8.2 已知 Phase-2 deferrals（不算 blocker）

- 完整 ACR／CompositionEngine／Auto Router  
- 全 official × 全國家 matrix／`all_location_guaranteed` 產品化  
- 每 binding 合約級 privacy／ZDR／expiry 自動化 publish gate  
- Gate B 全自動（維持 stub 可接受）  
- Frontend 完整三語 toast／一鍵套用（API solid 可先；UX 可平行）  
- VPN 真實 US／JP 矩陣（§7）  
- 全部 49 workers 人工精修 geo 文案（腳本生成 draft 即可進 HK solid）  
- 新 official Crew、US relay、付費 probe

### 8.3 明確非目標

- 用 VPN／relay **規避** provider ToS  
- Quote 後為了「救成功」而換 logical model  
- 宣稱全球同一套模型

---

## 9. Sibling 實作優先序（建議切片）

| 序 | 切片 | 驗收錨點 |
|----|------|----------|
| S1 | Official `createQuote` 接 geo resolver | HK 含 Gemini 的 official 不可無閘報價 |
| S2 | `auto_remount_quote` + §4 writer→DeepSeek | Remount 後可 Reserve；snapshot meta |
| S3 | Public crew Quote 同 S1／S2 | 不改作者列 |
| S4 | 測試鎖跨 class 禁止；developer→Minimax 表（有 ready 才接線） | 單測 |
| S5 | Catalog `geo_profile` draft（runtime_ready 全集） | schema＋seed；compiler 可仍吃 denylist |
| S6 | README／`12-*` 實作紀錄對齊本檔 | 文件 |

---

## 10. 相關文件

| 檔 | 角色 |
|----|------|
| [`08`](./08-decision-fail-policy-and-flows.md) | Fail／unknown 政策 SSOT |
| [`10`](./10-fallback-and-worker-geo-profile-clarification.md) | Phase1 心智 vs code |
| [`11`](./11-phase1b-suggest-and-asia-writers.md) | Suggest + asia writer |
| [`06`](./06-implementation-phases.md) | 分期 |
| ADR-0015／ADR-0008／`CONTEXT.md` | 架構裁決 |
| `worker/src/quotes/service.ts` | Official Quote 旁路（缺口） |
| `worker/src/geo/suggest.ts` | 同 class suggest |

---

## 11. 決策記錄（本檔）

| 議題 | 決策 |
|------|------|
| Unknown | → `asia_primary`（同 `08`） |
| Official／public 無路徑 | Quote 前同 class remount；否則 error |
| Post-quote | 禁止跨模型 |
| Minimax | developer／multimodal-text 優選；非萬能多媒體 |
| Geo profile | Catalog additive；全 runtime_ready 應有 profile |
| Solid HK | §6＋§8；Phase1／1b 不足 |
| VPN | 下一 session（§7） |
