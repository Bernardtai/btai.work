# Worker Catalog Schema Notes（provider-agnostic）

> 搭配 `plan/worker-catalog.json`（`$schema`: `btai.work/worker-catalog/v1`）。  
> **2026-07-27**：朝多 provider + rate cards 演進；**不破壞**既有 seed 欄位 — 以 **additive** 為主，舊欄位標 deprecated。  
> **2026-07-28（GAP-29）**：鎖定 `abilities`、`rate_cards`、`config_schema`、`search_tags`／`base_prompt`／`role_family`；盤點見 `plan/gap-29-catalog-seed.md`。  
> 權威決策：ADR-0008、ADR-0009、`CONTEXT.md`、`plan/mvp-spec.md`。

---

## 頂層

| 欄位 | 狀態 | 說明 |
|------|------|------|
| `catalog_version` | 現行 | 日期字串；**publish 時 bump**（ADR-0009） |
| `provider` | **deprecated** | 舊：單一 `"runware"`。改用 `providers[]` |
| `provider_note` | 現行 | 人類可讀遷移說明 |
| `providers` | 現行 | `["runware", "openrouter", "workers-ai", …]` |
| `roster_doc` | 現行 | 人類可讀名單路徑（例 `plan/worker-roster.md`） |
| `v0_roster_ids` / `v0_roster_count` | 現行 | MVP 首批 Base Worker 清單 |
| `tier_taxonomy` | 現行 | 職級顯示名（實習生／初級／中級／高級 × 文員／設計師／動畫師） |
| `rate_cards` | **現行（GAP-29）** | 全域 rate card 表；被 route／worker `rate_card_ids` 引用 |
| `price_profile_map` | **過渡** | 舊 `price_profile_key` → `rate_card_ids[]`；Catalog／Pricing 雙讀 |
| `model_routes` | 現行 → 擴充 | 見下 |
| `workers` / `crews` | 現行 | Worker 仍為 **role** |

---

## Model route（logical model）

舊形狀（仍可讀）：

```json
"text.mid": {
  "runware_model_id": "google/gemini-3.5-flash-lite",
  "capability": "text"
}
```

目標形狀（additive）：

```json
"text.mid": {
  "logical_model_id": "gemini-3.5-flash-lite",
  "capability": "text",
  "context_window": 1048576,
  "rate_card_ids": ["text.mid.input", "text.mid.output"],
  "abilities": { "vision": true, "thinking": false, "…": "…" },
  "config_schema": {
    "thinking_mode": {
      "type": "enum",
      "values": ["normal", "thinking", "max"],
      "default": "normal",
      "admin_editable": true,
      "user_visible": false
    }
  },
  "search_tags": ["writing", "longform", "multimodal"],
  "bindings": [
    {
      "provider": "openrouter",
      "provider_model_id": "google/gemini-3.5-flash-lite",
      "cost_basis_usd_per_m_prompt": 0.3,
      "cost_basis_usd_per_m_completion": 2.5,
      "priority": 1
    }
  ],
  "default_policy": "fastest_cheapest",
  "runware_model_id": "google/gemini-3.5-flash-lite"
}
```

| 規則 | 說明 |
|------|------|
| `logical_model_id` | 供應商無關的邏輯模型名 |
| `context_window` | token 上限（圖像／影片生成可為 `null`）；來自 provider 規格，非用戶可見 |
| `abilities` | Admin 可編；見下「Model abilities」 |
| `config_schema` | **GAP-29**：typed 可調旋鈕定義（resolution／thinking_mode…）；執行 adapter 組 request；未知 key 可 ignore（須文件化） |
| `search_tags` | 機讀標籤（搜尋／AI 路由提示）；可與 Worker `search_tags` 合併查詢 |
| `rate_card_ids` | 引用頂層 `rate_cards` |
| `bindings[]` | 同一 logical model 多 provider；`priority` 愈小愈優先（或 runtime fastest+cheapest） |
| `cost_basis_*` | binding 上 provider 成本提示（設價用）；**非**用戶 Credits |
| Fallback | 僅換 provider，不換 logical model；成本 ≤ rate basis |
| `runware_model_id` | **deprecated 相容欄位**；過渡期可指向 primary binding |
| 免費／實習生 | `rate_card` 全 0 或 Worker `product_tier: "intern"`；UI 顯示 **實習生** |

---

## Model abilities（Admin 可編；consumer 不展示 raw）

掛在 **logical model／`model_routes` 條目**上（不是 Worker 人名卡）。執行 adapter 讀取後組 request。

```json
"abilities": {
  "vision": true,
  "thinking": false,
  "structured_output": true,
  "tool_use": false,
  "input_modalities": ["text", "image"],
  "output_modalities": ["text"],
  "options": {
    "max_output_tokens": 8192,
    "temperature_default": 0.7,
    "thinking_budget": null
  }
}
```

| 欄位 | 說明 |
|------|------|
| `vision` | 是否接受圖像輸入（對齊研究 CSV multimodal） |
| `thinking` | 是否啟用／允許 extended thinking（provider 支援時） |
| `structured_output` | JSON／schema 輸出偏好 |
| `tool_use` | 工具呼叫（MVP 官方 Crew 可不開） |
| `input_modalities`／`output_modalities` | 模態集合；與頂層 `capability` 互補 |
| `options` | 執行預設（溫度、token 上限、thinking budget、default_resolution…）；**靜態預設**，與 `config_schema` 互補 |
| `unbound` / `local` | 可選旗標：TTS 未綁／本地 utility |
| `kind: local_tool` | **非 AI**：route 鍵建議 `tool.local`（勿用 `lm.utility-local` 假模型）；`logical_model_id: null`；`bindings: []` |

**Capability**（`text`／`image`／`video`／…）= 路由大類；**abilities** = 該模型細項旗標。兩者勿混稱（見 `CONTEXT.md`）。  
Utility／本地工具：`worker_kind: "local_tool"`，**不是** `logical_model_id: utility-local`。  
產品族三路：`tool.document_assembler`／`tool.image_converter`／`tool.video_processor`（舊 `tool.local` catch-all 已 retired）。  
Worker id：`document_assembler.utility.local` 等；flat Credits 見 `tool.*.per_job` rate cards。  
Skills／runtime 規劃：`plan/tool-skills-platform.md`（SkillRunner；**非** Workers for Platforms 動態腳本）。P3+ 可行性：`docs/research/skills-to-tools-possibilities.md`。

---

## Config schema（Admin 可編旋鈕；GAP-29）

掛在 **`model_routes`**。描述「可調什麼」，不是當次 request 的具體值。

```json
"config_schema": {
  "thinking_mode": {
    "type": "enum",
    "values": ["normal", "thinking", "max"],
    "default": "normal",
    "user_visible": false,
    "admin_editable": true,
    "description_zh": "普通 / 思考 / 最大思考預算"
  },
  "resolution": {
    "type": "enum",
    "values": ["1k", "1.5k", "2k"],
    "default": "1k",
    "user_visible": true,
    "admin_editable": true
  }
}
```

| 模態建議 | 典型 knobs |
|----------|------------|
| Text／文書 | `thinking_mode`（`normal`｜`thinking`｜`max`）、`max_output_tokens`、`temperature`、`thinking_budget` |
| Image／繪圖 | `resolution`（`1k`｜`1.5k`｜`2k`）、`aspect_ratio` |
| Video／動畫 | `resolution`（`480p`｜`720p`…）、`duration_seconds`（MVP 鎖定 5） |
| Speech | `voice_style`（TTS 就緒後） |
| Utility／`local_tool` | 產品族 knobs — 見 `plan/tool-skills-platform.md` §2；例：image=`fit_mode`／`quality`／`aspect_ratio`；document=`locale`／`page_size`／`template_id`；video=`operation`／`target_duration_seconds` |
| `skill_id` / `runtime` | **additive**（local_tool route）：對應 SkillRunner handler；`runtime`=`worker`｜`container`｜`workflow` |

**Catalog 驗證**：`config_schema.*.type`／`values`／`default` 合法；publish 時檢查。執行層：依 schema 組 adapter params；**ignore 未知 key** 須在 adapter 文件註明。

---

## Rate cards

```json
"rate_cards": {
  "text.mid.input": {
    "unit": "token",
    "credits_per_unit_block": 50,
    "unit_block_size": 1000,
    "markup_baked_in": true,
    "basis": "max_provider_cost_x2",
    "provisional": false,
    "cost_basis_usd_per_m": 0.3,
    "formula": "credits_per_1k = round2(usd_per_m × 2 × (1_000_000/12) / 1000)"
  },
  "image.junior.per_image": {
    "unit": "image",
    "credits_per_unit_block": 4000,
    "unit_block_size": 1,
    "markup_baked_in": true,
    "basis": "max_provider_cost_x2",
    "provisional": false,
    "cost_basis_usd_per_unit": 0.024,
    "formula": "credits_per_unit = round2(usd_per_unit × 2 × (1_000_000/12))"
  },
  "intern.zero": {
    "unit": "any",
    "credits_per_unit_block": 0,
    "unit_block_size": 1,
    "provisional": false,
    "product_name": "實習生",
    "product_name_en": "Intern"
  }
}
```

### Credit 設價公式（LOCKED — 2026-07-28）

常數（與 Top-up 對齊）：

| 常數 | 值 |
|------|-----|
| `USD_PER_MILLION_CREDITS` | **12**（$12 → 1,000,000 Credits） |
| `MARKUP` | **2**（catalog bake-in；Capture 不重算） |
| `CREDITS_PER_USD` | `1_000_000 / 12` |

**Token（input／output 分卡）**：

```
credits_per_1k = round2( usd_per_m × 2 × (1_000_000 / 12) / 1000 )
               = round2( usd_per_m × 2000 / 12 )
```

顯示：**Credits / 1k tokens**，固定 **兩位小數**。

「input + output together」= 兩邊各用同一 **max-cost provider** 的 prompt／completion $/M 分別算卡；1k in + 1k out 的 session 成本 = `input_rate + output_rate`。

**Image／video／query／page（非 token）**：

```
credits_per_unit = round2( usd_per_unit × 2 × (1_000_000 / 12) )
```

顯示例：Credits／image、Credits／second、Credits／1.5k（resolution tier）。

**Max-cost provider**：

對該 logical model 的所有 `bindings[]`，分數 = `(prompt$/M + completion$/M)` 或 `usd_per_unit`；取分數最高者作為 rate basis。較便宜 binding 只提高毛利，不調低用戶價。

**衝突決議**：舊 `docs/btai_work_credit_pricing_and_worker_rates.md` 的 3×／Expert 淨值敘事 **作廢**；以 **ADR-0008 + 本節 2× + $12/1M** 為準。

**範例（DeepSeek V4 Flash，$0.14 / $0.28 per M）**：

- input：`0.14 × 2000 / 12` → **23.33** Credits / 1k
- output：`0.28 × 2000 / 12` → **46.67** Credits / 1k
- 1k in + 1k out → **70.00** Credits

實作：`worker/src/catalog/credit-rate.ts`；重算 seed：`node docs/research/scripts/enrich-worker-catalog.mjs`。

| 欄位 | 說明 |
|------|------|
| `provisional` | `true` = 成本來源仍估價（例 TTS unbound、Playground est.） |
| `legacy_price_profile_key` | 過渡對照舊 profile |
| `basis` | `max_provider_cost_x2`／`free_provider`／`local_utility`／`placeholder_unbound` |

**計費**：按 rate-card **單位批次**換算；**不**對未滿批次做 `ceil`。  
**Quote ceiling**：`max_units × rate`；Capture ≤ ceiling。  
`price_profile_key`（worker）：**deprecated** → `rate_card_ids`；`price_profile_map` 雙讀。

---

## Worker（one logical model + persona packaging）

> **2026-07-28 identity fix**：Worker 唯一身分 = **單一邏輯模型**＋角色包裝；`role_title`／`tier`／`role_family` 是**屬性**，不是唯一鍵。同職稱可有多名員工。

| 欄位 | 用戶可見？ | 說明 |
|------|------------|------|
| `id` | ❌（穩定鍵）／Admin ✅ | 例 `clerk.intern.deepseek-v4-flash`；模式 `{role}.{tier}.{logical_model_slug}`。**禁止**僅 `clerk.intern`（role.tier） |
| `legacy_ids[]` | ❌ | 舊 role-tier id（遷移註記） |
| `logical_model_id` | ❌／Admin ✅ | 與 `model_route` 對齊的單一邏輯模型 |
| `person_names` | ✅ | **結構化人名**：`{ en, "zh-TW", "zh-CN" }`（同職稱也須不同人名） |
| `person_name` / `person_name_zh` / `person_name_zh_cn` | ✅ | **dual-read 相容**；寫入時與 `person_names` 同步 |
| `role_title` / `display_name` / `tier` | ✅ | 職稱＋職級；**可重複**於多名員工 |
| `role_family` / `role_family_zh` | ✅（可） | 類型族：`clerk`／`designer`／`animator`／`voice`／`utility` |
| `input_modalities[]` / `output_modalities[]` | ✅ | **分開**的輸入／輸出模態；應對齊所綁模型 abilities |
| `modality` | 過渡 | **deprecated 摘要**；Admin 列表以 in／out 為準 |
| `specialties[]` / `specialty_tags[]` | ✅ | 擅長（用戶文案；搜尋用） |
| `search_tags[]` | 部分／後端 | 機讀標籤；用戶搜尋可映射；**AI 選 Worker** 提示 |
| `base_prompt` | ❌（Admin ✅） | **勿**角色扮演人設（禁止 `You are Intern Kai…`）。須：跟隨用戶語言回覆；結構化詳答。可加短角色結構指引 |
| `description` | ✅（可） | 短說明（Admin／可映射 consumer） |
| `v0_roster` | ❌ | `true` = MVP 首批 roster |
| `context_window` | ❌ | 對齊所綁 logical model（可選） |
| `avatar_url` | ✅（可） | 頭像／肖像 URL（可選） |
| `sort_order` / `featured` | ❌／部分 | Admin 排序與精選旗標（可選） |
| `visibility` | ❌ | `public`／`internal`／`hidden`（可選） |
| `notes` | ❌ | 內部 Admin 備註（可選） |
| `status` | Admin | `active`／`draft`／`disabled`；與 `enabled`／`executable` 並存 |
| `rate_unit` | ❌ | `token`／`image`／`second`／`speech`／`utility` |
| `rate_card_ids[]` | ❌ | 權威 Credits 引用；優先於 `price_profile_key` |
| `official_crews[]` / `edit_crew_pool` | ❌ | 官方 Crew／Edit 選單 |
| `bindings[]` | ❌ | **僅**服務同一 logical model 的多 provider；可含 `cost_basis_*`、可選 `config_overrides` |
| `model_route` | ❌ | 後端 only；鍵為 `lm.{logical_model_id}`（1 worker → 1 route／model） |
| `runware_model_id` | ❌ | deprecated |
| `price_profile_key` | ❌ | deprecated → rate cards |
| `product_tier: "intern"` | ✅ 若 0 Credits | 顯示「實習生」 |

### 同職稱多名員工範例

```json
[
  {
    "id": "clerk.intern.deepseek-v4-flash",
    "role_title": "實習生文員",
    "person_names": { "en": "Intern Flash", "zh-TW": "實習生閃" },
    "logical_model_id": "deepseek-v4-flash"
  },
  {
    "id": "clerk.intern.qwen3.5-35b-a3b",
    "role_title": "實習生文員",
    "person_names": { "en": "Intern Qian", "zh-TW": "實習生千" },
    "logical_model_id": "qwen3.5-35b-a3b"
  }
]
```

### 人名範例

```json
"person_names": {
  "en": "Mr Ben",
  "zh-TW": "小奔",
  "zh-CN": "小奔"
}
```

### 模態範例

```json
"input_modalities": ["text", "image"],
"output_modalities": ["text"],
"modality": "text"
```

用戶 **永不** 在 consumer UI 看到 provider 或 raw model id（Build：選 **職級** only）。  
名單：`plan/worker-roster.md`；GAP-29 盤點：`plan/gap-29-catalog-seed.md`。

---

## model_routes（logical model registry）

鍵改為 **`lm.{logical_model_id}`**（例 `lm.deepseek-v4-flash`）。舊鍵如 `text.junior` 存於 `legacy_route_keys[]`。多個 Worker 可共用同一 route（各自仍只綁一個模型）；一名 Worker **不可**混多個不同 logical model。

---

## USD_PER_CREDIT

不在 catalog JSON 內硬編碼亦可；平台常數例：`USD 12 → 1_000_000 Credits`（Top-up）。與 rate card **分離**。

---

## 遷移檢查清單

- [x] 加 `providers`、各 route `bindings`／`logical_model_id`／`context_window`（不刪舊 key）
- [x] v0 roster 人名／擅長／`v0_roster`（見 `plan/worker-roster.md`）
- [x] 加 `abilities`（vision／thinking／options…）於各 `model_routes`（GAP-29 seed）
- [x] 加 `rate_cards`＋`price_profile_map`（Credits 多數仍 `provisional` v0 seed）
- [x] 加 `config_schema`、`search_tags`、`base_prompt`、`role_family`（v0 workers）
- [x] Seed 雙寫 `price_profile_key` ↔ `rate_card_ids`／`price_profile_map`
- [x] `person_names`（en／zh-TW／zh-CN）＋ worker `input_modalities`／`output_modalities`（Admin Workers UI）
- [x] **Worker id = role.tier.model-slug**；同職稱可多名；`model_routes` → `lm.*`
- [x] base_prompt：跟隨用戶語言＋結構化詳答（去角色扮演人設）
- [x] 上線前依真實成本 **2× 重算** Credits（`2026-07-28-rate-formula-v1`；token 2dp）
- [x] STT binding（`lm.grok-stt-1.0`；取代 `lm.speech-unbound` TTS placeholder）
- [ ] TTS binding（尚無獨立 TTS worker）
- [ ] Consumer 正規化表 `0002_mvp_seed.sql` 對齊新 worker id（見 `worker_id_migration`）
- [ ] OpenAPI／contract 更新 ProviderRegistry＋`/v1/admin/*`（GAP-26／30）
- [ ] **draft → publish**：publish 時 bump `catalog_version`；consumer 只讀 published（ADR-0009）
- [ ] Admin 寫入路徑＝Catalog 深模組；seed JSON＝空庫 bootstrap（ADR-0009）
- [ ] `admin_users`＋bootstrap `ADMIN_LOGIN`／`ADMIN_PASS`（hash；非 `users.is_admin`）
