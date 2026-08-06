# Tool / Skills 平台規劃（local_tool → SkillRunner）

> **性質**：產品／架構決策＋P0–P2 實作狀態。  
> **日期**：2026-07-29  
> **對齊**：`CONTEXT.md`、`plan/architecture.md`、`plan/worker-catalog.json`、ADR-0007／0008／0009。  
> **研究深潛**（skills → tools 可行性，**非**本檔）：[`docs/research/skills-to-tools-possibilities.md`](../docs/research/skills-to-tools-possibilities.md)

---

## 0. 實作狀態（P0–P2）

| 項目 | 狀態 | 說明 |
|------|------|------|
| **SkillRunner** (`worker/src/skills/`) | ✅ | `run(skill_id, input, config)` + `config_schema` 驗證；Registry 分派（**非** WfP） |
| 既有 3 skills | ✅ 註冊 | `skill.document.assemble`／`image.convert`／`video.process` — stub／`needs_container` |
| **P1 `audio_converter`** | ✅ Catalog + stub | `skill.audio.convert` · 3 cr／job · `runtime_status: needs_container` |
| **P1 `text_normalizer`** | ✅ **可跑** | `skill.text.normalize` · 1 cr／job · 確定性 md／text 清理 |
| **P2 `transcript_cleaner`** | ✅ **可跑** | `skill.transcript.cleanup` · 2 cr／job · SRT／VTT／text → md |
| **P2 `media_transcriber`** | ✅ Catalog + stub | `skill.media.transcribe` · 2 cr／15s · `needs_stt_provider`；拒社群 URL |
| Catalog seed | ✅ | `catalog_version`: `2026-07-29-add-coder-workers-v1`（+5 coder developers；先前 auto-beta／Laguna／four-workers＋ADR-0008） |
| Crew／Queue execute 串接 | 🟡 部分 | **P0 膠水** `worker/src/execute/`：TaskStep → Lane A｜B｜C → R2；雪景／PDF 專用路徑仍在；通用 crew 走 catalog glue |
| Research Jr＋Sr execute | ✅ **done** | Lane B OpenRouter；`npm run research:smoke` → `.scratch/research-smoke/` |
| Container／ffmpeg | ❌ 未做 | audio／video 需 Container |
| STT provider 綁定 | ❌ 未做 | Workers AI Whisper／外部 STT 有 key 再接 |
| YT 影片內容師 execute | ⏸ **deferred** | 本階段不做（Research-only）；勿排進本 sprint |
| Image→GLB execute | ⏸ **deferred** | 本階段不做（Research-only）；勿排進本 sprint |

**驗證**：`npm test -- worker/src/skills`；Admin → Catalog reload／publish（dev 自動依 version 覆寫 draft+published）。

---

## Grilled decisions（locked · 2026-07-29）

| 區 | 鎖定 |
|----|------|
| **P0 膠水** | TaskStep → Lane **A｜B｜C** → R2 → Quote／Reserve／Capture／Release **先打通** |
| **Runtime** | **全 server-side Cloudflare**（Workers／Queue／Containers 視需要）；**禁止** client-side 執行 |
| **SkillRunner** | 靜態 registry＝**確定性** tools only；**Research／img→GLB ≠ `local_tool`** |
| **本階段範圍** | **4 個 Catalog Workers** only；**不做**官方 research Crew／Edit Crew DoD |
| **失敗／計費** | 多步＝**Progressive Capture**；失敗顯示 mid error，提供 **rerun** 或 **edit input** |
| **UI** | Consumer：角色名／tier／描述／Credits；Admin：route／skill／provider |
| **建置序（膠水後）** | **(1) Research Jr＋Sr**（最有用）→ **(2) YT 影片內容師** → **(3) Image→GLB** |

### Grilled build status（2026-07-29 · Research-only）

| Checklist（§7.4） | 狀態 | 備註 |
|-------------------|------|------|
| 3. Execute 膠水 P0 | ✅ 夠用切片 | `worker/src/execute/`：**Lane B Research** 為主；resolve＋OpenRouter＋R2／mock＋credits usage；ledger 終點 Capture（逐步 partial Capture＝gap） |
| 4. Research Jr＋Sr | ✅ **done** | Jr `researcher.junior.deepseek-v4-flash`；Sr `researcher.senior.gemini-3.1-pro-preview`；`executable: true`；Live：`npm run research:smoke`。若 Gemini OR 區域 403，smoke 以 `OPENROUTER_MODEL_RESEARCH`（預設 deepseek-v4-pro）重試 |
| 5. YT 影片內容師 | ⏸ **deferred** | **不做**本階段 execute／測試 |
| 6. Image→GLB | ⏸ **deferred** | **不做**本階段 execute／測試 |
| Quote worker research | 🟡 | `computeQuote('worker', researcher.*)` 已有；consumer 單 worker Task／D1 workers seed 可能仍缺 |
| 官方 research Crew DoD | ❌ 不做（本階段） | — |

**4 Catalog Workers（用戶面向；非「skills」）**

1. **Junior researcher** — Lane **B** ProviderRegistry；較輕 model／rounds／resources；desc 說明何時選  
2. **Senior researcher** — Lane **B**；更多 rounds／LLM、較好 model／skill config、較詳；**價／model 不同**  
3. **YT 影片內容師（mid）** — **YouTube URL only**（無上傳、無其他社群）；Caption（TranscriptAPI）→ 失敗則 **audio only** + `x-ai/grok-stt-1.0` → `transcript_cleaner`；用戶自負 ToS／版權；Credits **1000–20000／link**（caption 低端／STT 高端）；內部成本參考 xAI ~$0.1/hr（min 1hr）  
4. **Image → GLB maker** — server-side LLM＋skill 編排（Lane **B／C**），非確定性 tool；**MVP DoD 含 GLB 輸出**

深潛／Decision 細節 → [`docs/research/proposed-workers-research-yt-img2threejs.md`](../docs/research/proposed-workers-research-yt-img2threejs.md)。

---

## 1. 詞彙與分層（先鎖語意）

| 層 | 產品／機讀名 | 是什麼 | 不是什麼 |
|----|--------------|--------|----------|
| **Catalog Worker** | `document_assembler.utility.local` 等 | 用戶可見的**角色**（人名＋職稱＋flat Credits） | 實作二進位、provider SDK |
| **Model route / tool route** | `tool.document_assembler` | Catalog 路由鍵：`kind: local_tool`、abilities、`config_schema`、rate card | AI `logical_model_id` |
| **Skill** | 實作 id 如 `skill.document.assemble_pdf` | 嚴格 I/O 契約的**確定性（或受控）作業單元** | Crew、Agent、用戶腳本 |
| **SkillRunner** | 深模組 | `run(skill_id, input, config) → artifact + usage` | 薄 HTTP／Queue 膠水 |
| **Provider** | Runware／OpenRouter | **生成式** AI binding | local_tool 執行器 |
| **Runtime host** | Workers / Containers / Workflows | 實際跑 Skill 的 compute | Catalog 本身 |

**產品原則**：用戶選 **Worker（角色）**；Admin／Catalog 綁 **route + skill_id + config**；執行層只認 **skill_id + 驗證後的 I/O**。  
Skills **不是** Marketplace 用戶上傳碼（那是 Phase 5+／Sandbox 議題）。MVP skills = **first-party、靜態部署、registry 分派**。

---

## 2. 既有三工具：`config_schema` MVP

現況（`plan/worker-catalog.json`）：

| Route | 已有 knobs | Flat fee |
|-------|------------|----------|
| `tool.document_assembler` | `output_format` | 10 cr／job |
| `tool.image_converter` | `output_format`, `max_width`, `max_height` | 2 cr／job |
| `tool.video_processor` | `output_container`, `video_codec`, `audio_codec` | 5 cr／job |

### 2.1 `tool.image_converter`

| Key | Type | 預設 | 說明 |
|-----|------|------|------|
| `output_format` | enum png\|jpg\|jpeg\|webp\|gif | `png` | 既有 |
| `max_width` / `max_height` | int 1–8192 \| null | null | 既有；等比縮放上限 |
| `target_width` / `target_height` | int 1–8192 \| null | null | 明確目標畫布（兩者皆設才生效） |
| `fit_mode` | enum `contain`\|`cover`\|`stretch`\|`none` | `contain` | 有 max／target 邊時如何適配 |
| `quality` | int 1–100 | `85` | jpg／webp 壓縮；png 可 ignore |
| `strip_metadata` | boolean | `true` | EXIF／GPS 剝除（隱私預設開） |
| `aspect_ratio` | enum `original`\|`1:1`\|`16:9`\|`4:3`\|`9:16` | `original` | 裁切／留白策略配合 `fit_mode` |

**Runtime（2026-07-31）**：PNG in／out `runtime_ready`。AI 外擴見 `image_extender.utility.runware`（`tasks/plan-image-fit-extend-workers.md`）。

**Later**：`color_space`、`progressive_jpeg`、`lossless_webp`、`dpi`、`background_fill`、`batch_zip`；JPEG／WebP decode。

### 2.2 `tool.document_assembler`

| Key | Type | 預設 | 說明 |
|-----|------|------|------|
| `output_format` | enum pdf\|docx\|pptx\|xlsx | `pdf` | MVP runtime 可先只實作 pdf |
| `locale` | enum `auto`\|`en`\|`zh-TW`\|`zh-CN` | `auto` | 字體／斷行／數字格式；**非**翻譯 |
| `page_size` | enum `a4`\|`letter` | `a4` | PDF／列印頁面 |
| `template_id` | enum（鎖定清單） | `modern_simple` | 對齊 PDF 工作室單一模板 |
| `embed_images` | boolean | `true` | 是否嵌入輸入圖 |

**Later**：`margins_mm`、`header_footer`、`toc`、`watermark`、多模板；翻譯 → **AI Worker**。

### 2.3 `tool.video_processor`

對齊雪景 ADR-0007：靜音 I2V → 疊 BGM。

| Key | Type | 預設 | 說明 |
|-----|------|------|------|
| `operation` | enum `mux_audio`\|`mute`\|`transcode`\|`trim`\|`concat` | `mux_audio` | 雪景用 `mux_audio` |
| `output_container` | enum mp4\|webm\|mov | `mp4` | 既有 |
| `video_codec` / `audio_codec` | 既有 | h264／aac | Admin 為主；`none`＝無音軌 |
| `target_duration_seconds` | number 1–120 \| null | null | trim／mux 對齊（雪景 5） |
| `audio_asset_ref` | string \| null | null | BGM／音軌 asset id 或 catalog 內建鍵 |

**Later**：bitrate／scale／fps、字幕燒錄、長片分段 → Workflows／Containers。

### 2.4 Catalog 落地

- **MVP knobs** 已／應 additive 寫入 `model_routes.*.config_schema`。
- Runtime **仍可 ignore 未知 key**；未實作的 enum 值回 `unsupported_config`。
- **不要**為 later knobs 提前塞滿 schema。

---

## 3. 優先序 backlog（一行）

> **四 Workers＋膠水建置序**見 **Grilled decisions**／**§7**；下表保留完整 backlog。

| Pri | 項目 | 一行 |
|-----|------|------|
| **P0** | 既有三族 `tool.*` | config MVP + SkillRunner 骨架；runtime 仍 gap |
| **P1** | `audio_converter`／`text_normalizer` | ✅ catalog；text **可跑**；audio 待 Container |
| **P2** | `transcript_cleaner`／`media_transcriber` | ✅ cleaner 可跑；STT stub；**拒**社群 URL |
| **P3** | `web_fetch_md`（Defuddle） | URL／HTML → md；Workers+linkedom；勿混 AI researcher → [研究](../docs/research/defuddle-tools-worker.md) |
| **P3** | Research Junior／Senior | **Lane B**（非 `local_tool`）；Jr 輕／Sr 重；**建置 #1**（膠水後）→ [提案](../docs/research/proposed-workers-research-yt-img2threejs.md) |
| **P3** | YT 影片內容師（mid） | **YouTube URL only**；caption → audio+STT fallback → cleaner；Credits 1k–20k／link → [提案](../docs/research/proposed-workers-research-yt-img2threejs.md) · [social-link](../docs/research/social-link-transcript-worker.md) |
| **P3** | `web_researcher.*` execute | AI Worker + search；長跑 Queue／Workflows；rate＝token+query |
| **P4** | `archive_packer`／字幕燒錄 | zip；或併入 video `operation` |
| **P4** | Image→GLB maker | Lane **B／C**；**非** local_tool；**MVP DoD＝GLB** → [提案](../docs/research/proposed-workers-research-yt-img2threejs.md) |
| **P5** | 用戶自訂 Skill 碼 | WfP／Sandbox；Marketplace／Phase 5+ |

**政策鎖（grill）**：本階段 **YouTube URL only**（無上傳產品、無 FB／IG／TT）；Research／img→GLB **≠** SkillRunner `local_tool`。見 **Grilled decisions**。

---

## 4. 鎖定架構

**Decision：MVP→v1 採用「Catalog Worker + Skill Registry +（可選）Container runtime」，不採用 Workers for Platforms 作為 first-party skill 動態載入。**

| 選項 | 判定 |
|------|------|
| **A** 單一 Worker + Skill Registry | **採用** — first-party skills |
| **B** Workers for Platforms | **不用**（預留 Marketplace） |
| **C** Containers／Sandbox | 重媒體／ffmpeg runtime adapter |
| **D** Queues／Workflows／DO | 長任務編排；HTTP 只 enqueue |

```
TaskStep (queue message)
  → resolve Catalog: worker_id → route (tool.* | lm.*)
       ├─ lm.*  → ProviderRegistry.execute(binding, input)
       └─ tool.* → SkillRunner.run({ skill_id, input, config })
                       ├─ handlers[skill_id]           // Workers 內
                       └─ containerAdapter.exec(...)   // ffmpeg／重 PDF
  → R2 artifact + usage → Capture／Release
```

| Module | 小接口 | 藏在裡面 |
|--------|--------|----------|
| **SkillRunner** | `run({ skill_id, input, config, assets }) → { artifact, usage, warnings }` | schema、handler 表、Container、超時、冪等 |
| **ProviderRegistry** | 維持現狀（生成式） | 勿把 ffmpeg 塞進 Provider |
| **Catalog** | `kind: local_tool` + `skill_id` + `runtime` | draft→publish |

`runtime`: `worker`｜`container`｜`workflow`（執行提示，非用戶可見）。

**限制**：Workers CPU ≤ ~5 min；無原生 ffmpeg；社交 ToS → 連結抓取 ≠ local_tool。

### 4.1 三條 runtime lanes（統一分流）

| Lane | Catalog 形狀 | 執行器 | Credits | 典型 |
|------|--------------|--------|---------|------|
| **A · Deterministic tool** | `kind: local_tool` + `skill_id` | **SkillRunner**（± Container） | flat／單位卡 | convert、assemble、cleaner、Defuddle、YT caption HTTP |
| **B · Generative AI** | `lm.*` + bindings | **ProviderRegistry** | rate-formula-v1（token／image／query…） | researcher、writer、image／video gen |
| **C · Hybrid job** | Crew／`internal_steps` 或多 step Queue | A **然後** B（或反之） | 逐步 Quote／Capture 加總 | research brief（fetch→LLM）；YT→cleaner→AI；img→Three.js sculpt |

分流規則：確定性 I/O → A；生成式 → B；**禁止**把 LLM research／img2threejs 迴圈假扮成 A。深潛與三提案分析 → [`docs/research/proposed-workers-research-yt-img2threejs.md`](../docs/research/proposed-workers-research-yt-img2threejs.md)。

---

## 5. Internal tools 部署（SkillRunner as platform tools）

First-party skills＝**內部工具**：與 AI workers 同一套 Catalog／Credits／Queue，但執行模組分開。

1. **單一真相**：用戶選 Catalog **Worker**；Admin 綁 `route` +（`skill_id` **或** `logical_model_id`）+ rate card；execute 只認 skill／binding，不認「人名」。  
2. **靜態部署**：handlers 進 `worker/src/skills/` Registry（選項 A）；**不**用 WfP 動態載入 first-party。  
3. **膠水**：TaskStep／HTTP Execute → resolve catalog → Lane A｜B｜C → R2 artifact → Reserve／Capture／Release。  
4. **http_provider**：外部 caption／fetch API 掛在 SkillRunner adapter（Bearer＋UA），**不**塞進 OpenRouter／Runware ProviderRegistry。  
5. **門檻**：Crew／TaskStep execute 串接（§7.4 #3）仍為缺口；P3+ 工具先研究閘門再 registry（見 §3／§7／研究索引）。

---

## 6. 與現有文件

| 文件 | 關係 |
|------|------|
| `plan/worker-roster.md` | 三族 local_tool 已列；runtime 仍 gap |
| `plan/admin-panel.md` | Admin 顯示 local_tool；execute 仍 gap |
| `plan/prototype-snow-scene.md` | BGM mux = `video_processor` + `operation=mux_audio` |
| `plan/prototype-pdf-crew.md` | Step 3 = `document_assembler` |
| `plan/architecture.md` | SkillRunner 深模組列 |
| `docs/research/skills-to-tools-possibilities.md` | skills→tools 索引＋庫存表 |
| `docs/research/proposed-workers-research-yt-img2threejs.md` | Research／YT／img2threejs 提案深潛 |

---

## 7. 建議建置順序（4 Catalog Workers + execute 膠水）

> **Grill 鎖定**：先 **P0 膠水**，再 **Research Jr＋Sr → YT → Image→GLB**。細節見 **Grilled decisions** 與 [`docs/research/proposed-workers-research-yt-img2threejs.md`](../docs/research/proposed-workers-research-yt-img2threejs.md)。

### 7.1 一句結論

| 優先 | 做什麼 | Lane | 為何 |
|------|--------|------|------|
| **0** | TaskStep → **Lane A｜B｜C** → R2 → Quote／Reserve／Capture／Release | 膠水 | Catalog 否則只是櫥窗；全 CF server-side |
| **1** | **Research Junior＋Senior** | **B**（± A fetch） | 最有用；輕／重配置＋價差 |
| **2** | **YT 影片內容師（mid）** | **C**（A caption／STT＋cleaner） | YouTube URL only；caption→audio+STT |
| **3** | **Image → GLB maker** | **B／C** | 非 `local_tool`；**DoD＝GLB** |

本階段 **不做**官方 research Crew／Edit Crew DoD。

### 7.2 Shared glue（一次建、四產品共用）

```
TaskStep
  → Catalog.resolve(worker_id) → { kind, skill_id | logical_model_id, rate_cards, config }
  → lane:
       A  SkillRunner.run({ skill_id, input, config })     // flat usage
       B  ProviderRegistry.execute(binding, input)          // token／query usage
       C  依序跑 A／B steps（Queue 多 TaskStep；本階段非官方 Crew DoD）
  → write R2 artifact_key
  → Progressive Capture｜失敗 mid error → rerun／edit input
```

| 共用件 | 職責 | 非職責 |
|--------|------|--------|
| **Catalog resolve** | worker → route／skill／lm／rates | 執行媒體 |
| **SkillRunner** | 靜態 registry；確定性／http adapter | LLM、Research、img→GLB、WfP |
| **ProviderRegistry** | 生成式 binding | ffmpeg、caption scrape |
| **Credits 帳本** | Quote→Reserve→**Progressive** Capture／Release | 產品文案 |
| **Consumer UI** | 角色名／tier／描述／Credits | route／model／skill id |
| **Admin UI** | draft→publish；route／skill／provider | — |

**Credits 掛法（統一）**

- Lane **A**：flat（或單位卡）→ Capture `usage.credits`。  
- Lane **B**：rate-formula-v1 → Capture provider usage × bake-in 卡。  
- Lane **C**：**Progressive Capture**（成功步 Capture）；失敗 → mid error + rerun／edit input（已 Capture 步不自動退）。

### 7.3 Per-worker（產品切片）

| Worker | Catalog 形狀 | 實作／膠水 | 用戶見 |
|--------|--------------|------------|--------|
| **Research Junior** | `researcher.junior.*` · `lm.*` · 較輕 model／rounds | Lane **B** only（± A fetch）；**非** local_tool | Jr 角色＋desc（何時選）＋較低 Credits |
| **Research Senior** | `researcher.senior.*` · 較重 model／rounds／detail | 同 **B**；價／model **不同**於 Jr | Sr 角色＋desc＋較高 Credits |
| **YT 影片內容師** | mid · YouTube URL allowlist | Caption（TranscriptAPI）→ fail：**audio only** + `x-ai/grok-stt-1.0` → cleaner；用戶自負 ToS／版權 | 角色／tier／desc／**1000–20000**／link |
| **Image→GLB** | mid｜senior · `lm.*` + 編排 | Lane **B／C** server-side；**非**確定性 tool；**artifact＝GLB** | 角色／tier／desc／Credits |

### 7.4 建置順序（可執行 checklist）

1. ~~Catalog MVP `config_schema` + `skill_id`／`runtime`。~~ ✅  
2. ~~SkillRunner 骨架 + P1／P2 catalog。~~ ✅  
3. ~~**Execute 膠水 P0**：TaskStep → Lane 分流 → R2 → Quote／Reserve／Capture／Release（`tool.*` flat + 一條 `lm.*`）。~~ ✅（垂直切片；ledger progressive partial Capture 仍 gap）  
4. ~~**Research #1**：Jr＋Sr ProviderRegistry；輕／重配置與價差；**勿** `local_tool`；**不做**官方 research Crew DoD。~~ ✅  
5. **YT 影片內容師**：⏸ **deferred**（Research-only 範圍外；execute 未開始）  
6. **Image→GLB**：⏸ **deferred**（Research-only 範圍外；execute 未開始）  
7. **PDF assemble**／**雪景 mux**（prototype；與 #3 共用膠水；不擋上列產品序）。  
8. **Defuddle**（可與 Research 並行，不插隊 P0 膠水）。  
9. **禁止**：client-side 執行；WfP first-party；假 local_tool research／GLB；FB／IG／TT；官方 Edit Crew DoD（本階段）。

### 7.5 與舊「下一步」對照

原「上傳＝YT MVP／TS-only sculpt」已由 grill **覆寫**：YT＝**URL only＋caption→STT**；img＝**GLB DoD**；序＝膠水 → Research → YT → GLB。

---

## 8. 參考

- CF：[Workers for Platforms](https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/) · [CPU limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time) · [Workflows](https://developers.cloudflare.com/workflows/reference/limits/) · [Sandbox](https://developers.cloudflare.com/sandbox/)／[Containers](https://developers.cloudflare.com/containers/)  
- 研究：[skills-to-tools-possibilities.md](../docs/research/skills-to-tools-possibilities.md) · [proposed-workers-research-yt-img2threejs.md](../docs/research/proposed-workers-research-yt-img2threejs.md) · [youtube-transcript-skills.md](../docs/research/youtube-transcript-skills.md) · [social-link-transcript-worker.md](../docs/research/social-link-transcript-worker.md) · [defuddle-tools-worker.md](../docs/research/defuddle-tools-worker.md)
