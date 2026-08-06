# AI 模型目錄：OpenRouter、Runware 與比較供應商

> **資料擷取日期**：2026-07-26  
> **專案**：btai.work（btai_v2）  
> **用途**：評估 prototype／生產路徑可用的多模態模型與定價

---

## 執行摘要

本報告彙整 **OpenRouter**（345 個 chat/vision 模型 + 38 個 Image API 模型）與 **Runware**（`modelSearch`：video **112**、curated checkpoint **177**）的可用模型。

**與 btai_v2 的關聯**：
- **生產路徑**（CONTEXT.md）：SiliconFlow 100%，無 OpenRouter user path
- **Prototype 現況**：雪景短片 v5 使用 **OpenRouter**（`moonshotai/kimi-k2.6` vision）+ **Runware**（`bytedance:seedream@5.0-pro`、`bytedance:seedance@2.0-fast`）
- **.env 已配置**：`OPENROUTER_*`、`RUNWARE_*`、`SILICONFLOW_*`（金鑰不在此報告揭露）

**關鍵發現**：
1. **OpenRouter** 覆蓋最廣的 **文字/vision LLM**；**14 個 $0 免費模型**（含 vision）；無專用 OCR 端點。
2. **Runware** 強於 **圖片/影片生成**；經 `modelSearch` 取得 **112 個影片模型**（先前僅 2 列，因 2026 日期篩選過嚴）。
3. **3D 生成**不在 MVP 範圍；Runware 無穩定 REST 3D 路徑，建議以 **2D 圖片 + I2V** 替代。
4. 雪景 Crew 成本敏感路徑：Seedance 480p ≈ **$0.06/秒** + Seedream ≈ **$0.05/張** + Kimi K2.6 vision 極低成本。

**各類別模型數量（CSV 主檔）**：

| 類別 | 模型列數 |
|------|---------|
| 文字/圖片 → 文字 (`text_image_to_text`) | 144 |
| 文字/圖片 → 圖片 (`text_image_to_image`) | 197 |
| 文字/圖片 → 影片 (`text_image_to_video`) | 90 |
| 文字/圖片/影片 → 影片 (`text_image_video_to_video`) | 37 |
| OCR → 文字 (`ocr_to_text`) | 2 |
| 網路搜尋 → 文字 (`search_internet_to_text`) | 2 |
| **合計** | **472** |

> 影片類別自 4 列擴充至 **127 列**（T2V/I2V 90 + V2V 37）。完整清單見 [CSV](./ai-model-catalog-openrouter-runware.csv)；`recommended=true` 為各層級精選。

---

## AI 模型選用計畫

選用原則：**Cloudflare Workers HTTPS REST**（OpenRouter / Runware）、對齊 btai_v2 場景（雪景 I2V、PDF 工作室、vision 分析、行銷視覺）、成本與品質平衡。  
職級隱喻：**實習生**（暫時免費）→ **初級文員**（cheap）→ **中級**（mid）→ **高級**（expensive）。

### 文字/圖片 → 文字

#### 實習生（暫時免費）
1. **Google: Gemma 4 31B (free)** — $0 / $0 | 擅長：vision、中英通用、實驗 | 選用理由：OpenRouter 免費 vision 模型，適合 prototype 試 prompt。
2. **NVIDIA: Nemotron 3 Nano Omni (free)** — $0 / $0 | 擅長：vision、低延遲、高效推理 | 選用理由：輕量 multimodal，Workers 呼叫成本低。
3. **Ling-3.0-flash (free)** — $0 / $0 | 擅長：快速 chat、低成本 | 選用理由：極低延遲免費路由，適合簡單文案草稿。
4. **Free Models Router** — $0 / $0 | 擅長：自動路由、成本優化 | 選用理由：不確定模型時的免費 fallback。
5. **Poolside: Laguna M.1 (free)** — $0 / $0 | 擅長：通用 chat、程式輔助 | 選用理由：免費層中較穩定的通用選項。

#### 初級文員（cheap）
1. **DeepSeek: DeepSeek V4 Flash** — $0.094/M · $0.19/M | 擅長：推理、快速回應 | 選用理由：低成本主力，適合大量文字處理。
2. **Qwen: Qwen3.5-Flash** — $0.065/M · $0.26/M | 擅長：vision、多語言 | 選用理由：便宜且支援圖片理解，PDF/vision 場景佳。
3. **ByteDance Seed: Seed-2.0-Mini** — $0.10/M · $0.40/M | 擅長：vision、低延遲 | 選用理由：字節跳動輕量 vision，適合圖片描述。
4. **Z.ai: GLM 4.7 Flash** — $0.06/M · $0.40/M | 擅長：中英雙語、快速 | 選用理由：中文場景性價比高。
5. **Qwen: Qwen3.5-9B** — $0.10/M · $0.15/M | 擅長：vision、多語言 | 選用理由：小參數 vision，適合邊緣 quote 試算。

#### 中級（mid）
1. **MoonshotAI: Kimi K2.6** — $0.646/M · $2.72/M | 擅長：vision 分析、長上下文、中英 | 選用理由：**雪景 prototype 已驗證**；讀圖 + prompt 首選。
2. **DeepSeek: DeepSeek V4 Pro** — $0.435/M · $0.87/M | 擅長：長文、推理、低成本 | 選用理由：PDF 工作室作家候選；CONTEXT 研究模型。
3. **Google: Gemini 3.5 Flash Lite** — $0.30/M · $2.50/M | 擅長：vision、快速 multimodal | 選用理由：Google vision 低價線，雪景備選。
4. **Qwen: Qwen3.5 Plus 2026-04-20** — $0.30/M · $1.80/M | 擅長：vision、多語言推理 | 選用理由：平衡品質與單價的中階 vision。
5. **MoonshotAI: Kimi K2.5** — $0.57/M · $2.85/M | 擅長：vision、長上下文 | 選用理由：K2.6 前身，已於專案流程驗證。

#### 高級（expensive）
1. **Anthropic: Claude Opus 4.8** — $5/M · $25/M | 擅長：複雜推理、agent、長文 | 選用理由：最高品質通用推理，關鍵決策用。
2. **Anthropic: Claude Sonnet 5** — $2/M · $10/M | 擅長：編碼、寫作、平衡品質 | 選用理由：高品質但比 Opus 經濟。
3. **OpenAI: GPT-5.4 Pro** — $30/M · $180/M | 擅長：旗艦推理、工具使用 | 選用理由：OpenAI 頂規，疑難任務備選。
4. **MoonshotAI: Kimi K3** — $3/M · $15/M | 擅長：vision、長上下文、中英 | 選用理由：Moonshot 旗艦 multimodal。
5. **Google: Gemini 3.1 Pro Preview** — $2/M · $12/M | 擅長：vision、推理、長上下文 | 選用理由：Google 高階 preview，複雜文件理解。

**摘要**：日常 prototype 用 **Kimi K2.6 + DeepSeek V4**；免費層用 **Gemma 4 31B / Nemotron Omni** 試驗；高階任務才升 **Opus / GPT-5.4 Pro**。CSV 共 144 列，14 列 `cost_category=free`。

---

### 文字/圖片 → 圖片

#### 實習生（暫時免費）
1. **Z-Image-Turbo (runware:z-image@turbo)** — Playground（低價） | 擅長：快速 T2I、雙語文字 | 選用理由：Runware 最快圖像線，試圖首選。
2. **Seedream 5.0 Lite (bytedance:seedream@5.0-lite)** — ~$0.024/張 | 擅長：參考圖編輯、快速迭代 | 選用理由：Seedream 輕量版，接近免費試用成本。
3. **Kandinsky 5.0 Image Lite** — Playground | 擅長：T2I、I2I | 選用理由：輕量開源路線備選。
4. **Riverflow 2.0 Fast** — Playground | 擅長：快速 T2I | 選用理由：Sourceful 快速線，行銷草稿。
5. **Riverflow 2.5 Fast** — Playground | 擅長：快速 T2I/I2I | 選用理由：較新版本快速迭代。

#### 初級文員（cheap）
1. **OpenAI: GPT Image 1 Mini** — 見 endpoint | 擅長：圖片生成、編輯 | 選用理由：OpenRouter 低價 OpenAI 圖像。
2. **Sourceful: Riverflow V2 Fast** — 見 endpoint | 擅長：低延遲 T2I | 選用理由：OpenRouter 快速插圖。
3. **Sourceful: Riverflow V2.5 Fast** — 見 endpoint | 擅長：快速 T2I/I2I | 選用理由：PDF 模板插圖草稿。
4. **Krea: Krea 2 Medium Turbo** — 見 endpoint | 擅長：風格控制、行銷視覺 | 選用理由：Turbo 線性價比佳。
5. **Google: Nano Banana 2 Lite** — 見 endpoint | 擅長：multimodal 圖像、快速 | 選用理由：Gemini 圖像輕量版。

#### 中級（mid）
1. **Seedream 5.0 Pro (bytedance:seedream@5.0-pro)** — $0.048–0.096/張 | 擅長：參考圖編輯、終場景 | 選用理由：**雪景 prototype 終場景圖**；單參考圖一致性佳。
2. **Google: Nano Banana Pro** — 見 endpoint | 擅長：高品質 T2I、推理 | 選用理由：Gemini 圖像旗艦 preview。
3. **Black Forest Labs: FLUX.2 Klein 4B** — 見 endpoint | 擅長：風格控制、視覺設計 | 選用理由：FLUX 輕量，行銷視覺常用。
4. **Recraft: Recraft V4.1 Pro** — 見 endpoint | 擅長：品牌視覺、向量風格 | 選用理由：行銷素材與模板插圖。
5. **Sourceful: Riverflow V2.5 Pro** — 見 endpoint | 擅長：參考編輯、產品圖 | 選用理由：平衡品質與價格。

#### 高級（expensive）
1. **OpenAI: GPT-5.4 Image 2** — 見 endpoint | 擅長：旗艦圖像、編輯 | 選用理由：最高品質 OpenAI 圖像。
2. **OpenAI: GPT Image 2** — 見 endpoint | 擅長：寫實、編輯 | 選用理由：正式稿備選。
3. **Recraft: Recraft V4.1 Pro Vector** — 見 endpoint | 擅長：向量、品牌一致性 | 選用理由：需可縮放品牌素材時。
4. **Krea: Krea 2 Large** — 見 endpoint | 擅長：高品質風格圖 | 選用理由：視覺品質優先場景。
5. **xAI: Grok Imagine Image Quality** — 見 endpoint | 擅長：寫實、創意 | 選用理由：高品質創意視覺備選。

**摘要**：雪景與參考圖編輯鎖定 **Seedream 5.0 Pro**；PDF 插圖用 **Riverflow / Recraft**；試驗用 **Z-Image-Turbo / Seedream Lite**。CSV 含 OpenRouter 38 + Runware curated 圖像模型。

---

### 文字/圖片 → 影片

> Runware `modelSearch` category=video 共 **112** 模型；CSV 納入 **90** 列 T2V/I2V（2025+，排除 Civitai/LoRA/區域鎖定）。  
> **注意**：Runware 影片目前無永久 $0 免費層；新帳戶試用額度見 Runware 控制台。

#### 實習生（暫時免費）
- 無穩定免費影片模型。試用額度可跑 **Seedance 2.0 Mini** 或 **Wan2.6 Flash** 做低成本驗證。

#### 初級文員（cheap）
1. **Seedance 2.0 Mini** — ~$0.04/秒 (480p) | 擅長：I2V、T2V、快速 | 選用理由：最便宜 Seedance 線，適合批量試鏡。
2. **Wan2.6 Flash** — ~$0.03/秒 | 擅長：I2V、快速推理 | 選用理由：阿里輕量影片，低延遲迭代。
3. **Wan2.7** — ~$0.05/秒 | 擅長：I2V、動態真實感 | 選用理由：較新 Wan 線，動作表現提升。
4. **LTX-2.3 Fast** — ~$0.04/秒 | 擅長：T2V/I2V、音畫同步 | 選用理由：Lightricks 快速線。
5. **PixVerse V5 Fast** — Playground | 擅長：低延遲 T2V/I2V | 選用理由：快速社群短片草稿。

#### 中級（mid）
1. **Seedance 2.0 Fast** — $0.06/秒 (480p) | 擅長：首尾幀 I2V、快速 | 選用理由：**雪景 prototype 主力**；支援 `frameImages` first/last。
2. **Seedance 2.0** — ~$0.10/秒 (480p) | 擅長：高品質 I2V、電影感 | 選用理由：品質優先時升級；已於 v5 前版驗證。
3. **Kling VIDEO 3.0 Turbo** — ~$0.08/秒 | 擅長：多鏡頭、唇形同步 | 選用理由：Kling 快速線，人物動作佳。
4. **Kling VIDEO 3.0 Standard** — ~$0.10/秒 | 擅長：I2V、參考影片 | 選用理由：runware.mjs fallback 候選。
5. **Gemini Omni Flash** — ~$0.10/秒 | 擅長：T2V/I2V/V2V、多輪編輯 | 選用理由：Google 多模態影片，可編輯。

#### 高級（expensive）
1. **Kling VIDEO 3.0 Omni Pro** — ~$0.18/秒 | 擅長：參考影片、高保真 | 選用理由：Kling 頂規，複雜場景。
2. **Runway Aleph 2.0** — ~$0.25/秒 | 擅長：V2V 編輯、電影級 | 選用理由：專業後期編輯。
3. **Veo 3.1 Lite** — ~$0.12/秒 | 擅長：T2V/I2V、電影感 | 選用理由：Google 影片旗艦輕量版。
4. **Kling VIDEO 3.0 Pro** — ~$0.14/秒 | 擅長：高保真 I2V | 選用理由：品質與成本平衡的高階 Kling。
5. **Grok Imagine Video 1.5** — ~$0.08/秒 | 擅長：I2V、創意動態 | 選用理由：xAI 影片線備選。

**摘要**：雪景 I2V 鎖定 **Seedance 2.0-fast**（480p 5 秒 ≈ $0.30）；需更高品質升 **Seedance 2.0** 或 **Kling 3.0**；完整 90 模型見 CSV `group=text_image_to_video`。

#### 文字/圖片/影片 → 影片（V2V 精選）

| 層級 | 推薦模型 | 用途 |
|------|----------|------|
| 初級 | PixVerse Modify | 影片局部編輯 |
| 中級 | Gemini Omni Flash、P-Video-Replace、Seedance 2.0 Fast、Grok Imagine Video、BytePlus Video Enhancement Standard | 替換、增強、快剪 |
| 高級 | Runway Aleph 2.0、Topaz Starlight 2.5、BytePlus Enhancement Pro、Kling O3 Pro、lipsync-2-pro | 專業後期、4K 唇形同步 |

CSV `text_image_video_to_video`：**37 列**（自 2 列擴充）。

---

### 移除：3D

**不在 MVP 範圍。** Runware `modelSearch` 雖可搜到 3D 相關條目，但無穩定、文件完整的 **HTTPS REST 3D 生成**路徑可從 Cloudflare Workers 呼叫；且 btai_v2 兩個官方 Crew（雪景短片、PDF 工作室）皆不需要 3D 輸出。

**建議替代方案**：
| 需求 | 替代 |
|------|------|
| 產品展示 | Runware **Seedream 5.0 Pro** 參考圖編輯 |
| 動態展示 | **Seedance 2.0-fast** I2V（首尾幀） |
| 遊戲資產 | Phase 2+ 再評估；非 MVP |

CSV 已移除 `text_image_to_3d` 群組。

---

### OCR / 網路搜尋

**OCR → 文字**
- OpenRouter / Runware **皆無專用 OCR 端點**（CSV 標記 `(none)`）。
- **建議**：生產用 SiliconFlow **DeepSeek-OCR**；prototype 可用 **Kimi K2.6 / Qwen3.5-Flash** vision 讀圖抽字。

**網路搜尋 → 文字**
- Runware 無 grounding 模型。
- OpenRouter 可透過 **Perplexity Sonar** 系列（2025 發布，未納入 2026 日期篩選）或 **web 插件**。
- MVP 若需即時資訊，建議 Phase 2 整合 Sonar 或自建搜尋工具鏈。

---

## 方法論與資料來源

| 來源 | URL | 擷取方式 |
|------|-----|----------|
| OpenRouter Models API | https://openrouter.ai/api/v1/models | Bearer token |
| OpenRouter Image API | https://openrouter.ai/api/v1/images/models | 同上 |
| Runware modelSearch | https://api.runware.ai/v1 | POST `taskType: modelSearch` + `taskUUID` |
| 專案設定 | `.env`、`prototype/shared/runware.mjs` | 模型 ID 對照 |

**成本分級**（CSV 欄位 `cost_category`）：
| 類型 | free | cheap | mid | expensive |
|------|------|-------|-----|-----------|
| Token（$/M） | $0 | avg ≤ $0.5 | ≤ $5 | > $5 |
| 圖片（$/張） | $0 | ≤ $0.02 | ≤ $0.08 | > $0.08 |
| 影片（$/秒） | $0 | ≤ $0.05 | ≤ $0.15 | > $0.15 |

**篩選規則**：
- **文字/圖片 LLM & OpenRouter 圖像**：發布 **2026+**
- **Runware 影片**：**2025+** 或官方文件日期（放寬，避免 under-filter）
- **排除**：中國大陸專用、on-prem、Civitai LoRA、區域鎖定
- **Runware 圖像**：僅 `source=curated`，排除 LoRA training 條目

**CSV 產生**（canonical）：
```bash
source .env
node docs/research/scripts/refresh-model-catalog.mjs
```
精選標記來自 `docs/research/scripts/catalog-curated-picks.json`（`recommended` + `tier_role` 欄位）。

---

## 模型目錄（CSV）

- **主檔**：[ai-model-catalog-openrouter-runware.csv](./ai-model-catalog-openrouter-runware.csv)

| 欄位 | 說明 |
|------|------|
| `group` | 任務類別（如 `text_image_to_video`） |
| `cost_category` | `free` / `cheap` / `mid` / `expensive` |
| `recommended` | `true` = 計畫精選 |
| `tier_role` | 實習生 / 初級文員 / 中級 / 高級 |
| `good_at` | 3–8 個能力標籤 |

---

## 供應商比較

| 維度 | OpenRouter | Runware |
|------|------------|---------|
| 主要強項 | 統一 LLM/vision 路由；14 免費模型 | 圖片/影片生成；112 影片模型 |
| 定價 | Per-token / per-image | 生成時間 / per-request |
| OCR / 搜尋 | 無專用 OCR；Sonar 可搜尋 | 無 |
| btai_v2 角色 | Prototype vision/research | Prototype 雪景 I2V/圖片 |

---

## 依使用情境的建議

### 雪景短片 Crew（照片 → 5s MP4）
| 步驟 | 建議模型 | 供應商 |
|------|----------|--------|
| Vision 分析 + prompt | `moonshotai/kimi-k2.6` | OpenRouter |
| 終場景圖 | `bytedance:seedream@5.0-pro` | Runware |
| I2V（首尾幀） | `bytedance:seedance@2.0-fast` 480p | Runware |

### 結構化 PDF 工作室
| 步驟 | 建議模型 | 供應商 |
|------|----------|--------|
| 作家 | `deepseek/deepseek-v4-pro` | OpenRouter |
| 插圖 | `bytedance:seedream@5.0-lite` 或 Riverflow Fast | Runware / OpenRouter |
| OCR（若需） | DeepSeek-OCR | SiliconFlow（生產） |

---

## 限制與免責聲明

1. **定價波動**：標註 `Playground` / `est.` 的 Runware 價格非 API 保證價。
2. **免費層**：OpenRouter 免費模型可能有 RPM 限制；Runware 影片無永久免費層。
3. **安全**：本報告不包含 API 金鑰。
4. **生產路徑**：MVP 生產使用 SiliconFlow；本目錄服務 **供應商評估與 prototype 決策**。

---

## 2026-07-29 雙 provider 綁定（worker-catalog dual-provider-v1）

詳見 [catalog-validity-dual-provider-2026-07-29.md](./catalog-validity-dual-provider-2026-07-29.md)。

| 模型 | OpenRouter | Runware | Max-cost |
|------|------------|---------|----------|
| DeepSeek V4 Flash | `deepseek/deepseek-v4-flash` $0.14/$0.28 | **`deepseek:v4@flash`** ~$0.076/$0.153 | OR |
| Kimi K2.6 | `moonshotai/kimi-k2.6` | `moonshotai:kimi@k2.6` ~$0.90/$4.20 | **RW** → 150/700 Credits/1k |
| Gemma 4 31B | free | `google:gemma@4-31b` | intern 仍 0 Credits |
| Gemini 3.1 Pro | preview + customtools | `google:gemini@3.1-pro` | 持平 $2/$12 |
| Riverflow 2.0 Fast | `sourceful/riverflow-v2-fast`（Image） | `sourceful:riverflow-2.0@fast` | ~$0.02 |

假模型 `lm.utility-local` → **`tool.local`**（`kind: local_tool`，無 AI binding）。

重跑：`node docs/research/scripts/enrich-worker-catalog.mjs`  
驗證：`node docs/research/scripts/validate-worker-catalog.mjs`

---

## 2026-07-28 定價對帳（worker-catalog enrich → rate-formula-v1）

| 模型 | 來源 | 成本（對帳） | Credits（公式） |
|------|------|-------------|----------------|
| Gemma 4 31B free | OpenRouter live | $0 / $0 | intern.zero = 0 |
| DeepSeek V4 Flash | OpenRouter live | **$0.14 / $0.28** per M | **23.33 / 46.67** per 1k |
| Gemini 3.5 Flash Lite | OpenRouter live | $0.30 / $2.50 per M | **50.00 / 416.67** per 1k |
| Gemini 3.1 Pro Preview | OpenRouter live（+ customtools 雙 bind） | $2 / $12 per M | **333.33 / 2000.00** per 1k |
| Kimi K2.6 | OpenRouter live | $0.646 / $2.72 per M | **107.67 / 453.33** per 1k |
| Qwen3.5-35B-A3B | OpenRouter live | $0.14 / $1.00 per M |（intern 產品仍 0 Credits） |
| Seedream 5.0 Lite/Pro | Runware research CSV | $0.024 / ~$0.072 per image | **4000 / 12000** per image |
| Seedance 2.0 Mini/Fast | Runware research CSV | $0.04 est. / $0.06 per sec | **6666.67 / 10000** per sec |
| Kling VIDEO O3 Pro | Runware research CSV | ~$0.18/sec est. | **30000** per sec（provisional cost） |
| Riverflow 2.0 Fast | Runware Playground | ~$0.02/image **provisional** | **3333.33** per image |
| Speech unbound | — | **deferred** | placeholder card |
| Local utility | — | 無模型 | 0 Credits |

公式：`credits = round2(provider_usd × 2 × (1_000_000/12) [/1000 for tokens])`；基準＝max-cost binding。  
衝突：舊 3× 文件作廢，以 ADR-0008／本表為準。

重跑 enrich：`node docs/research/scripts/enrich-worker-catalog.mjs`  
驗證 seed：`node docs/research/scripts/validate-worker-catalog.mjs`  
D1 reload：Admin →「從 seed 重載 draft」→ `RELOAD_DRAFT_FROM_SEED` → 發布。

*報告更新：2026-07-28 · rate-formula-v1*
