# Worker Roster v0（首版名單）

> **狀態**：plan seed（2026-07-29）— **local-tool-families-v1**  
> **權威機讀**：`plan/worker-catalog.json`（`catalog_version`: `2026-07-29-add-coder-workers-v1`）  
> **來源**：`docs/research/ai-model-catalog-openrouter-runware.md` + OpenRouter／Runware live API + `CONTEXT.md`  
> **原則**：用戶只見 **角色人名＋職級＋擅長**；model ID／provider 僅實作者／Admin 用（ADR-0008 Role-forward）。  
> **id 模式**：`{role}.{tier}.{logical_model_slug}` — 職稱／職級**不是**唯一鍵；本地工具用 `{role}.utility.local`。

---

## 選取原則

研究目錄有大量 recommended 模型。MVP seed **v0 roster = 14 名**：

| 需求 | 覆蓋 |
|------|------|
| 官方雪景短片 | `animator.mid.seedance-2.0-fast`（內含 vision／終幀／I2V）＋ `video_processor` mux 鉤子 |
| 官方 PDF 工作室 | writer + graphic_designer + **document_assembler** |
| Edit Crew 可組裝 | video_generator、image_editor、quality_inspector、voice_actor、**三個 local_tool**、**四名真免費實習生文員** |
| 實習生定義 | **僅** provider 真免費（OR `:free` / $0）；**禁止**把付費模型標成 intern |
| 本地工具 | **三產品族**（非 catch-all）：文件組裝／圖片轉檔／影片處理；`worker_kind: local_tool`；無 AI model |

**Later**：catalog 其餘角色、TTS binding、local_tool execute runtime、consumer `0002_mvp_seed.sql` 對齊新 id。

---

## v0 一覽（14 名）

| # | worker_id | 人名 | 職稱 | Logical model | Provider | Notes |
|---|-----------|------|------|---------------|----------|-------|
| 1 | `quality_inspector.junior.deepseek-v4-flash` | Mr Ben | 初級質檢員 | DeepSeek V4 Flash | OR＋RW | **付費** $0.14/$0.28；非免費 |
| 2 | `writer.mid.gemini-3.5-flash-lite` | Ms Wen | 中級文員 | Gemini 3.5 Flash Lite | OpenRouter | PDF step 1 |
| 2b | `writer.mid.deepseek-v4-flash` | Ms Quill | 中級文員 | DeepSeek V4 Flash | OR＋RW | Asia-safe writer（geo enforce） |
| 3 | `graphic_designer.junior.seedream-5.0-lite` | Ms Lin | 初級設計師 | Seedream 5.0 Lite | Runware | PDF step 2 |
| 4 | `image_editor.mid.riverflow-2.0-fast` | Mr Ray | 中級設計師 | Riverflow 2.0 Fast | RW＋OR image | |
| 5 | `animator.mid.seedance-2.0-fast` | Ms Snow | 中級動畫師 | Seedance 2.0 Fast | Runware | 雪景 |
| 6 | `video_generator.junior.seedance-2.0-mini` | Mr Clip | 初級動畫師 | Seedance 2.0 Mini | Runware | 最便宜生成影片 |
| 7 | `voice_actor.junior.grok-stt-1.0` | Ms Vox | 語音轉寫員 | Grok STT 1.0 | OpenRouter | STT；277.78 Credits／分鐘（ADR-0008 2×）；legacy `speech-unbound` |
| 8 | `document_assembler.utility.local` | Mr Bind | 文件組裝員 | —（local_tool） | — | **10 Credits／job**；pdf/docx/pptx/xlsx |
| 9 | `image_converter.utility.local` | Ms Pixel | 圖片轉檔員 | —（local_tool） | — | **2 Credits／job**；PNG fit／crop **runtime_ready** |
| 9b | `image_extender.utility.runware` | Ms Extend | 影像延伸員 | FLUX Outpainting | Runware | **~33333 Credits／image**（$0.10/MP×2×）；HITL outpaint |
| 10 | `video_processor.utility.local` | Ms Edit | 影片處理員 | —（local_tool） | — | **5 Credits／job**；mux／轉碼 |
| 11 | `clerk.intern.gemma-4-31b-it-free` | Intern Kai | **實習生文員** | Gemma 4 31B free | OR＋RW | OR $0；RW 有價；產品 0 |
| 12 | `clerk.intern.gemma-4-26b-a4b-it-free` | Intern Gem | **實習生文員** | Gemma 4 26B A4B free | OR only | 真免費 |
| 13 | `clerk.intern.nemotron-3-nano-omni-free` | Intern Neo | **實習生文員** | Nemotron 3 Nano Omni free | OR only | 真免費 |
| 14 | `clerk.intern.gpt-oss-20b-free` | Intern Oss | **實習生文員** | gpt-oss-20b free | OR only | 真免費 |

### 已移除（誤標 intern）

| 舊 id | 原因 |
|-------|------|
| `clerk.intern.deepseek-v4-flash` | Provider 付費；與 junior DeepSeek 重複語意；勿稱免費 |
| `clerk.intern.qwen3.5-35b-a3b` | Provider 付費；無 RW；產品 0 屬吸收成本、易誤解 |

### 新增 focus 員工（非 v0 官方 Crew 必備；Edit Crew 可選）

| worker_id | 人名 | 職稱 | Model | Provider | Credits |
|-----------|------|------|-------|----------|---------|
| `musician.junior.lyria-3-clip-preview` | Ms Clip | 初級音樂人 | Lyria 3 Clip Preview | OpenRouter | **2777.78**/秒（2×；provisional）；時長 **>30s** |
| `musician.senior.lyria-3-pro-preview` | Mr Opus | 高級音樂人 | Lyria 3 Pro Preview | OpenRouter | **222.22**/秒（2×；provisional）；時長 **>30s** |
| `video_generator.junior.p-video-animate` | Mr Pulse | 初級動畫師（focus） | P-Video-Animate | Runware | **5000**/秒 720p · **10000**/秒 1080p（2×） |
| `video_generator.junior.p-video-avatar` | Ms Speak | 初級動畫師（focus） | P-Video-Avatar | Runware | **4166.67**/秒 720p · **7500**/秒 1080p（2×） |
| `video_generator.senior.heygen-avatar-5` | Ms Twin | 高級動畫師 | HeyGen Avatar V | Runware | **16666.67**/秒（\$0.10 × 2×） |
| `3d_generator.junior.tripo-v3.1` | Ms Mesh | 初級3D生成師 | Tripo 3D v3.1 | Runware | **50000**/次文字 · **66666.67**/次圖像（2×） |
| `3d_generator.senior.hunyuan-3d-3.1-pro` | Mr Yuan | 高級3D生成師 | Hunyuan 3D 3.1 Pro | Runware | **37500–87500**/次依模式（2×） |
| `background_remover.junior.bria-51` | Ms Cut | 初級去背員（影片 focus） | Bria Video RemBG | Runware | **700**/秒（\$0.0042 × 2×） |
| `video_enhancer.senior.bytedance-video-enhancement-pro` | Ms Clarity | 高級影片增強師 | BytePlus Enhancement Pro | Runware | **22956.67**/秒 2K · **45913.33**/秒 4K（2×；provisional） |
| `video_transcriber.junior.memories-1` | Ms Memo | 初級影片轉錄員（focus） | Memories Video Captioning | Runware | **333.33**/秒（\$0.002 × 2×） |

### 新增（2026-07-29-add-four-workers-v1）

| worker_id | 人名 | 職稱 | Model | Provider | Credits |
|-----------|------|------|-------|----------|---------|
| `graphic_designer.mid.krea-2-medium-turbo` | Ms Kira | 中級設計師 | Krea 2 Medium Turbo | OR＋RW | **2500**/圖（\$0.015 × 2×；provisional） |
| `researcher.intern.ling-3.0-flash-free` | Intern Ling | 實習生研究員 | Ling-3.0-flash free | OR only | **0** |
| `content_moderator.intern.nemotron-3.5-content-safety-free` | Intern Guard | 實習生內容審核員 | Nemotron 3.5 Content Safety free | OR only | **0** |
| `developer.mid.minimax-m3` | Mr Max | 中級開發工程師 | MiniMax M3 | OR＋RW | **50**/1k in · **200**/1k out（\$0.30/\$1.20 × 2×） |

### 新增（2026-07-29-add-laguna-s-21-v1）

| worker_id | 人名 | 職稱 | Model | Provider | Credits |
|-----------|------|------|-------|----------|---------|
| `developer.intern.laguna-s-2.1-free` | Intern Laguna | 實習生開發工程師 | Laguna S 2.1 free | OR only | **0** |

### 新增（2026-07-29-add-auto-beta-clerk-v1）

| worker_id | 人名 | 職稱 | Model | Provider | Credits |
|-----------|------|------|-------|----------|---------|
| `clerk.mid.auto-beta` | 小助 | 通用小助手／中級文書助手 | Auto Router (Beta) | OR only | **71.5**/1k in · **205.85**/1k out（Top-5 加權暫定 \$0.429/\$1.2351 × 2×；provisional） |

### 新增（2026-07-29-add-coder-workers-v1）

| worker_id | 人名 | 職稱 | Model | Provider | Credits |
|-----------|------|------|-------|----------|---------|
| `developer.intern.north-mini-code-free` | Intern North | 實習生開發工程師 | North Mini Code free | OR only | **0** |
| `developer.mid.kat-coder-air-v2.5` | Mr Kat | 中級開發工程師 | KAT-Coder-Air V2.5 | OR only | **25**/1k in · **100**/1k out（\$0.15/\$0.60 × 2×） |
| `developer.mid.qwen3-coder-next` | Ms Next | 中級開發工程師 | Qwen3 Coder Next | OR only | **30**/1k in · **150**/1k out（\$0.18/\$0.90 × 2×） |
| `developer.mid.kimi-k2.7-code` | Mr Kimi | 中級開發工程師 | Kimi K2.7 Code | OR only | **121.67**/1k in · **583.33**/1k out（\$0.73/\$3.50 × 2×） |
| `developer.senior.gpt-5.2-codex` | Ms Codex | 高級開發工程師 | GPT-5.2-Codex | OR only | **291.67**/1k in · **2333.33**/1k out（\$1.75/\$14 × 2×） |

### 已退役（catch-all utility-local）

| 舊 id | 遷移至 |
|-------|--------|
| `format_converter.utility.utility-local` | `document_assembler.utility.local` |
| `document_compiler.utility.utility-local` | `document_assembler.utility.local` |
| `video_editor.utility.utility-local` | `video_processor.utility.local` |

### 新增（2026-08-15-workers-ai-flux-schnell-v1）

| worker_id | 人名 | 職稱 | Model | Provider | Credits |
|-----------|------|------|-------|----------|---------|
| `graphic_designer.junior.flux-1-schnell` | Ms Swift | 初級設計師 | FLUX.1 Schnell | Workers AI | **108.67**/圖（\$0.000652 × 2×）；Assistant `generate_still` 預設。官方插圖仍用 Seedream |

### 新增（2026-08-16-doc-image-assistant-sheet-v1）

| worker_id | 人名 | 職稱 | Model | Provider | Credits |
|-----------|------|------|-------|----------|---------|
| `doc_image_assistant.junior.flux-1-schnell-sheet` | Ms Folio | 文件插圖助手 | FLUX.1 Schnell（2×2 sheet） | Workers AI | **108.67**/次生成（1 provider image → ≤4 裁切；非 4×） |

完整欄位與 migration map：`plan/worker-catalog.json` → `worker_id_migration`／`identity_rules`。

---

## Consumer 注意

正規化表 `worker/migrations/0002_mvp_seed.sql` 仍可能使用舊 id（`animator.standard` 等）。Admin／`catalog_documents` 以 JSON seed 為準。對齊 consumer 為 follow-up。

---

## 相關

- `plan/worker-catalog.schema.md`
- `plan/gap-29-catalog-seed.md`
- `plan/admin-panel.md`
