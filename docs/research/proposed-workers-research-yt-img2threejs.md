# 提案 Workers：Research／YouTube 字幕／Image→Three.js

> **性質**：研究＋產品／架構建議；**不實作** production scraper／img2threejs 雲端迴路。  
> **日期**：2026-07-29  
> **產品決策（短）**：[plan/tool-skills-platform.md](../../plan/tool-skills-platform.md) **Grilled decisions（locked）**、§3 backlog、§4.1 三 lanes、§7 建置序  
> **索引**：[skills-to-tools-possibilities.md](./skills-to-tools-possibilities.md)  
> **前置**：[social-link-transcript-worker.md](./social-link-transcript-worker.md) · [defuddle-tools-worker.md](./defuddle-tools-worker.md) · [youtube-transcript-skills.md](./youtube-transcript-skills.md)

**Credits 常數**（`plan/worker-catalog.schema.md` rate-formula-v1）：`MARKUP=2`；`$12 → 1M Credits`。

| 類型 | 公式 |
|------|------|
| Token | `credits_per_1k = round2(usd_per_m × 2 × (1e6/12) / 1000)` |
| 非 token | `credits = round2(usd_cost × 2 × (1e6/12))` |

---

## A) Research workers（Junior／Senior）

### A.1 判定

| 問題 | 答案 |
|------|------|
| **可能？** | **Yes** — 幾乎全是既有 AI catalog **角色包裝／Crew 編排**，不是新 `local_tool` |
| **假 local_tool？** | **否** — 研究＝生成式綜述；runtime 必須走 **ProviderRegistry**（LLM ± search／fetch tools） |
| **輸出** | **text／markdown**（可選結構化 JSON brief） |

### A.2 與既有 catalog 對照

| 產品意圖 | 既有 worker（示例） | tier／route | rate cards（現行） | 建議 |
|----------|---------------------|-------------|-------------------|------|
| **Junior researcher**（快、便宜、短 brief） | 尚無 `researcher.junior.*`；最接近 `web_researcher.junior.deepseek-v4-flash`、`summarizer.junior.*` | junior · `lm.deepseek-v4-flash` | `text.junior.*` **或** 誤標的 `web_search.per_query` only | **新增／重綁** `researcher.junior.*` → `text.junior.input/output`；若開搜尋另加 query 卡 |
| **Senior researcher**（深、結構化、caveats） | **`researcher.senior.gemini-3.1-pro-preview`**（洞見博士）已存在 | senior · `lm.gemini-3.1-pro-preview` | `text.senior.input` **333.33**/1k · `text.senior.output` **2000**/1k | **沿用**；強化 `base_prompt`／Crew 步驟即可 |
| Web 綜述 Junior／Senior | `web_researcher.junior|senior.*` | search modality | 目前多只掛 `web_search.per_query`（**2333.33**/query provisional） | 產品若要「研究報告」應 **token + query** 雙卡，勿只收 query |
| 領域包裝 | `market_researcher.mid.*`、`tech_researcher.mid.*`、`policy_researcher.mid.*` | mid · Flash Lite | `text.mid.*`（50／416.67 per 1k） | 垂直角色保留；通用 Junior／Senior 勿重複造輪 |

**結論**：不要為「研究員」開 `kind: local_tool`。要嘛 **reuse** `researcher.senior`／補 `researcher.junior`，要嘛用 **official Crew**（例既有 `official.research-brief` → senior）把 search／Defuddle 當 **上游 step**。

### A.3 建議 runtime（context-effective）

```
User brief + attachments
  → [optional] tool.web_fetch_md (Defuddle) × N URLs     // SkillRunner · flat
  → [optional] web_searcher / provider search tool × Q   // ProviderRegistry · per_query
  → researcher.junior|senior (LLM)                      // ProviderRegistry · tokens
  → R2 artifact: report.md (+ sources.json)
  → Capture token (+ query + fetch flats)
```

| 元件 | 角色 |
|------|------|
| **ProviderRegistry** | 主路徑：LLM 綜述／論證 |
| **SkillRunner** | 僅 upstream 確定性工具（Defuddle、text_normalizer） |
| **Queue／Workflows** | 多 URL／多 query 長跑；HTTP 只 enqueue |
| **假 skill** | 禁止把整段 research 塞進 `SkillRunner` 當「假確定性」 |

**Context 效率**：先 Defuddle 縮頁 → 再塞 LLM；限制 `max_sources`／`max_chars_per_source`；Junior 禁 vision／thinking；Senior 開 structured brief + caveats。

### A.4 Credits 草圖

| 項目 | Credits（catalog 現行） | 備註 |
|------|-------------------------|------|
| Junior text in／out | **23.33**／**46.67** per 1k | DeepSeek V4 Flash max-cost |
| Mid text in／out | **50**／**416.67** per 1k | Flash Lite（領域 researcher） |
| Senior text in／out | **333.33**／**2000** per 1k | Gemini 3.1 Pro |
| Web search query | **2333.33**／query | provisional；$0.014×2×(1e6/12) |
| Defuddle fetch | ~**2–5** flat／job（P3 建議） | 見 defuddle 研究 |

**Research job 混合計費（建議）**

| 模式 | 何時 | 計費 |
|------|------|------|
| **純 token** | 用戶已貼資料、無 search | `text.*.input/output` only |
| **token + query** | 開 web research | tokens + `web_search.per_query × Q` |
| **flat + token hybrid** | 產品要「一鍵研究包」可預測價 | Quote = `flat_job_fee`（含最多 Q queries／N fetches）+ overflow tokens；失敗 Release |

範例（Junior，2k in + 2k out，無 search）：`(2×23.33)+(2×46.67)` ≈ **140 Credits**。  
範例（Senior，4k in + 6k out + 3 queries）：`(4×333.33)+(6×2000)+(3×2333.33)` ≈ **~22.3k Credits**（search 主導成本 → 產品要限 Q）。

### A.5 Phase

| Phase | 內容 |
|-------|------|
| **Now** | Catalog 已有 senior／web／domain；**executable: false** → 先打通 ProviderRegistry execute |
| **P1 packaging** | 補 `researcher.junior.*`；修正 web_researcher rate cards＝token+query；官方 Crew `research-brief` |
| **P2** | Crew 串 Defuddle（P3 skill 就緒後）；max_sources／context budget knobs |
| **不做** | `skill.research.*` 當 local_tool；WfP 動態 research 腳本 |

### Decision: recommended path（A · Research）— **GRILL LOCKED**

| 鎖 | 決定 |
|----|------|
| **Lane** | **B**（ProviderRegistry）；上游 Defuddle／normalize＝可選 **A**；**本階段不做**官方 research Crew DoD |
| **Jr vs Sr** | **Junior**：較輕 model／rounds／resources；desc 說明何時選。**Senior**：更多 rounds／LLM、較好 model／skill config、較詳；**價／model 不同** |
| **先做** | 膠水後 **#1**（最有用）：補／綁 Jr＋強化 Sr；**全 CF server-side** |
| **Catalog／UI** | Consumer：角色名／tier／desc／Credits；Admin：route／skill／provider；**非** `kind: local_tool` |
| **Credits** | rate-formula-v1 token（± query）；失敗 mid error → rerun／edit input |
| **DoD（本階段）** | 選 Jr／Sr → brief → `report.md` → Capture；Jr 明顯更短／更便宜；**非** Edit Crew／官方 research Crew |
| **不做** | 假 `skill.research.*` local_tool；Jr＝Sr 同 prompt／同價；client-side 執行 |


---

## B) YouTube transcript（mid-level）

### B.1 判定

| 問題 | 答案 |
|------|------|
| **可能？** | **Partial** — YouTube caption／managed API **技術可行**；**不能**誠實承諾「任意 YouTube／任意社群」而無灰區 API 或上傳 fallback |
| **「any YouTube」？** | **否（產品文案）** — 無字幕、age-gate、地區、直播、會員、上游擋 IP 皆會失敗；官方 `captions.download` 僅自有片 |
| **Runtime** | Caption：`SkillRunner` + `http_provider`（Workers `fetch`）；**非** ProviderRegistry；可選 LLM 清理另走 AI |

完整 ToS／平台矩陣見 [social-link-transcript-worker.md](./social-link-transcript-worker.md)。

### B.2 對齊既有政策

| 現況 | 說明 |
|------|------|
| `skill.media.transcribe` | **拒** `source_url`／社群連結 |
| `skill.transcript.cleanup` | ✅ 可跑 · 2 cr／job · 上傳 SRT／VTT／text |
| Plan 閘門 | **Grill 覆寫**：本階段開 **YouTube URL only**（仍拒其他社群）→ 見 Decision B |

### B.3 How-to plan（分階段）

```
Grill-locked pipeline（YT 影片內容師 · mid）
  YouTube URL only（allowlist youtube.com／youtu.be）
    → TranscriptAPI captions（http_provider）
    → on failure: download **audio only** + x-ai/grok-stt-1.0
    → skill.transcript.cleanup
    → [optional] AI polish（ProviderRegistry）
  Credits: 1000–20000／link（caption 低／STT 高）
  失敗 → mid error + rerun／edit input（勿幻覺補稿）
  ❌ 上傳主路徑、❌ 其他社群
```

| 路徑 | CF fit | 建議 |
|------|--------|------|
| Managed caption REST（youtube-full 後端型） | Worker `fetch` | Phase 1a 首選形態 |
| Google OAuth captions | Worker + token store | 合規窄門（自有片） |
| yt-dlp／直連 timedtext | Container／易擋 | **不**當 SaaS 主路徑 |
| 上傳 only | 既有 skills | MVP |

### B.4 Credits 草圖

| 步驟 | Credits | 依據 |
|------|---------|------|
| Caption fetch（公式估） | ~**833**/成功（$0.005×2×1e6/12） | 偏貴 → **provisional flat 50–150** 較宜 |
| `transcript_cleaner` | **2**/job | catalog |
| STT 上傳 fallback | **2**/15s（provisional）→ 真 STT 後重 bake | catalog |
| Optional LLM polish | `text.*.*` per 1k | ProviderRegistry |

**Grill 鎖定 band**：每 link **1000–20000** Credits（caption→低端；STT fallback→高端）。內部：xAI STT ~$0.1/hr（min 1hr）須計入成本。Progressive Capture。

### B.5 Phase 一句

**Grill 鎖定**：YouTube URL only；caption→audio+STT→cleaner；Credits 1k–20k／link；永不 FB／IG／TT。（舊「MVP＝上傳」已覆寫。）

### Decision: recommended path（B · YT 影片內容師）— **GRILL LOCKED**

| 鎖 | 決定 |
|----|------|
| **產品名** | **YT 影片內容師（mid）** — Catalog Worker（非 skill） |
| **輸入** | **YouTube URL only**（無上傳產品、無 FB／IG／TT／其他社群行銷） |
| **管線** | TranscriptAPI **captions 優先** → 失敗則下載 **audio only** + `x-ai/grok-stt-1.0` STT → `transcript_cleaner` |
| **Lane** | **C**（A：caption／STT／cleaner；可選 B polish）；**全 CF server-side** |
| **合規** | **用戶自負** ToS／版權；文案須標示 |
| **Credits** | **1000–20000／link**（caption 成功→低端；STT fallback→高端）；內部成本參考 xAI STT ~$0.1/hr（**min 1hr**） |
| **失敗** | Progressive Capture；mid error → rerun／edit input |
| **排程** | 膠水＋Research **之後**（建置 #2） |
| **不做** | 上傳當主產品；任意社群；yt-dlp 整片；假 social scraper；client-side |


---

## C) Image → Three.js（img2threejs）

### C.1 一手事實（showcase／repo）

| 欄位 | 事實 |
|------|------|
| **Showcase** | https://img2threejs.github.io/img2threejs-showcase/ — 瀏覽器內 live 跑 **生成出的 TypeScript** Three.js 模型 |
| **主 repo** | https://github.com/hoainho/img2threejs（skill 本體；Apache **2.0**） |
| **是什麼** | **Agent skill**（Claude Code／Codex／OpenCode）＋ Python 3.10+ **stdlib** 閘門腳本；**不是** hosted REST API、不是 photogrammetry、不是下載 mesh pack |
| **輸出** | `ObjectSculptSpec` JSON + `createXxxModel()` **TypeScript factory** → `THREE.Group`（pivots／sockets／colliders）；**文字／程式碼**，非 GLB 為主產物 |
| **管線** | 圖 → probe／assessment／spec → 多 pass codegen（blockout→…→optimization）→ **瀏覽器渲染截圖** → agent vision 比對 → 自糾正（見上游 `docs/ARCHITECTURE.md`） |
| **Token 量級**（上游估） | 單物件約 **80k–180k** model tokens；角色更高 ~150k–350k（`docs/TOKEN_COST.md`） |
| **客戶端** | Showcase＝純前端 gallery；生成發生在 **agent 環境**，不是 CF Worker 內建模型 |

### C.2 判定

| 問題 | 答案 |
|------|------|
| **可能？** | **Partial** — 可做 btai **AI／Crew 產品**輸出 Three.js TS（或簡化單次 codegen）；**不能**把整包 img2threejs skill「丟上 Workers」當確定性 `local_tool` |
| **完整 fidelity？** | 需：**多輪 vision LLM** + **Python gates** + **headless／browser 渲染回饋** → Workflows／Container／長跑；遠超單次 Worker CPU |
| **回 GLB？** | 上游預設非 mesh；**grill 鎖定：MVP DoD 必須含 GLB**（另加 export／編排，非只交 TS） |

### C.3 Cloudflare 包裝選項

| 選項 | 判定 | 說明 |
|------|------|------|
| **A. SkillRunner local_tool 跑完整 skill** | **No** | 非確定性；依賴 agent 迴圈與瀏覽器工具 |
| **B. ProviderRegistry 單次／少次 vision→TS** | **Partial（推薦 MVP）** | 1–3 次 LLM：圖→spec 摘要→Three.js factory；無嚴格 quality gate；產出 R2 `.ts` + 前端預覽 |
| **C. Workflows + Container（Python scripts）+ Browser Rendering** | **Yes（高成本）** | 較接近上游 fidelity；Queue 長跑；Credits 高 |
| **D. 只回 scene JSON／GLB** | **Partial／Later** | JSON spec 可做；真 GLB 需另管線（非 img2threejs 核心） |
| **E. 客戶端跑 skill** | **Out of product** | 用戶本機 Claude Code；非 btai Credits 產品 |

**建議包裝**

| 欄位 | 建議 |
|------|------|
| Catalog | `threejs_sculptor.mid|senior.*`（AI worker／Crew），**非** `*.utility.local` |
| Route | `lm.*`（vision-capable）± Workflow `internal_steps` |
| Artifact | `model.ts` + `spec.json` + preview URL（客戶端 Three.js）；可選截圖 |
| 授權 | Apache-2.0 允許改編概念／腳本；**勿**宣稱「官方 img2threejs API」；標示輸出為重建／近似 |

### C.4 Credits 草圖

假設上游 **~100k tokens** 混合；粗拆 40k in + 60k out（工程估，非 SLA）：

| 定價卡 | 粗算 Credits／job |
|--------|-------------------|
| Mid text（50／416.67 per 1k） | `40×50 + 60×416.67` ≈ **27k** |
| Senior text（333.33／2000） | `40×333.33 + 60×2000` ≈ **133k** |
| Coding mid（同 mid $/M） | 同 ~**27k** 量級 |

另加：Browser Rendering／Container 分鐘費 → 非 token 公式另 bake。

**產品建議**

| 模式 | Credits |
|------|---------|
| **MVP one-shot** | 嚴格 token Capture（rate-formula-v1）；Quote ceiling 依 max_tokens |
| **Showcase「完整 sculpt」** | **flat job fee**（例 provisional 15k–40k mid／80k–150k senior）+ overflow token；或套餐含最多 N review cycles |
| **失敗** | soft-stop／refine 耗額需產品政策（部分 Capture vs 全 Release） |

### C.5 Phase

| Phase | 內容 |
|-------|------|
| **Research-only（現在）** | 本檔；不實作 scraper／完整 gate |
| **建置 #3** | LLM＋skill 編排（B／C）→ **GLB artifact**（DoD）；可附 preview |
| **Later** | 更多 pass／quality gate／接近上游 fidelity |

### C.6 Feasibility note（非實作）

Workers 可：存 R2 圖、呼叫 OpenRouter／Runware vision、寫回 `.ts` artifact、Pages 預覽。  
Workers **不宜**：嵌入完整 agent 迴圈、本機瀏覽器截圖比對、長時間 Python forge。完整 fidelity → **Workflows + Container（± Browser Rendering）**，成本與延遲需產品接受。

### Decision: recommended path（C · Image → GLB）— **GRILL LOCKED**

| 鎖 | 決定 |
|----|------|
| **產品名** | **Image → GLB maker** — Catalog Worker（非 skill／非 `local_tool`） |
| **Lane** | **B／C**：server-side LLM＋skill 編排（Workers／Queue／Containers）；**禁止** client-side |
| **MVP DoD** | 圖入 → **GLB 輸出**（R2 artifact）；可另附 preview；TS-only **不足** DoD |
| **Catalog／UI** | Consumer：角色／tier／desc／Credits；Admin：route／skill／provider；**禁止** `*.utility.local` |
| **Credits** | token／flat hybrid（另 bake）；Progressive Capture；失敗 mid error → rerun／edit |
| **排程** | 建置 **#3**（Research → YT **之後**） |
| **授權文案** | 可改編概念；**勿**稱「官方 img2threejs API」；標近似／重建 |
| **不做** | 確定性 SkillRunner 假扮；把 agent skill 丟上 Workers 當 local_tool |


---

## 跨提案對照（grill locked）

| 提案 | 可能 | Runtime lane | 主 Credits | Phase |
|------|------|--------------|------------|-------|
| **A Research Jr＋Sr** | Yes | **Lane B**（± A fetch） | token ± query；Jr／Sr 價差 | **建置 #1**（膠水後） |
| **B YT 影片內容師** | Yes（Partial fidelity） | **Lane C**（caption／STT＋cleaner） | **1000–20000／link** | **建置 #2**；URL only |
| **C Image→GLB** | Partial | **Lane B／C**（勿假 local_tool） | token／flat hybrid | **建置 #3**；**DoD＝GLB** |

**建置序**（plan §7）：**0 execute 膠水** → **1 Research Jr＋Sr** → **2 YT** → **3 Image→GLB**。本階段 **無**官方 research／Edit Crew DoD。

統一：Consumer＝角色／tier／desc／Credits；Admin＝route／skill／provider；**全 CF server-side**；Credits＝Quote→Reserve→**Progressive** Capture。

---

## 參考

- Catalog：`plan/worker-catalog.json`（researcher／web_researcher／rate cards）  
- Plan：`plan/tool-skills-platform.md`（§7 建議建置順序）  
- img2threejs README／ARCHITECTURE／TOKEN_COST（Apache-2.0）  
- Showcase：https://img2threejs.github.io/img2threejs-showcase/  
- Social／YT／Defuddle 研究：本目錄對應 md  

---

*建立：2026-07-29 · research-only · Decision 區塊 grill-locked 2026-07-29*
