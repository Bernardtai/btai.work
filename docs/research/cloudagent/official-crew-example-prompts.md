# Official Crew example prompts（回歸／網站同源）

> 日期：2026-08-15  
> 網站展示：`apps/web` Home「官方 Crew 範例」  
> 資料：`apps/web/src/lib/officialCrewExamples.ts`  
> Smoke：`scripts/production-crew-smoke.mts`（文字 Crew 用同一組 zh-TW 提示）

消費者 UI **不**露出模型／provider 名。本檔給工程回歸用。

## 路徑裁決（與 CONTEXT／final-approach 對齊）

| 步驟類型 | 官方預設 | 備註 |
|----------|----------|------|
| 文字（writer／researcher／QI／planner） | Workers AI `@cf/zai-org/glm-4.7-flash` | glm 為 CF-only logical model；禁止假 Dual-bind DeepSeek／Gemini |
| 圖（Seedream／Riverflow／outpaint） | Runware | 官方成品不改 FLUX |
| 影片 I2V（Seedance） | Runware | 無 hosted `@cf/` 影片 |
| assembler／mux／document-intelligence | local_tool | 不綁 Workers AI |

## 2026-08-15 實測

| 層 | 結果 |
|----|------|
| 本機 unit（planner／catalog-text／geo／home gallery） | **PASS**（99 tests） |
| 本機 platform-proxy Planner | **PASS**：`workers-ai` `@cf/zai-org/glm-4.7-flash` success（~15s）；draft 選 `writer.mid.glm-4.7-flash`；無 model leak |
| Production Stage A `build-crew` | **FAIL（CF-first miss）**：建成 Crew 的文字步是 `writer.mid.deepseek-v4-flash`（opaque `wkr_4857…`），不是 glm。生產 allowlist **尚未 republish** glm workers |
| Production Stage B `official.qa-polished-brief-pack` Quote | **FAIL** `WORKER_REF_UNKNOWN`：`writer.mid.glm-4.7-flash` 不在生產已發布 workers。官方 Crew 步驟已指 glm，員工尚未進 published catalog |
| REST `/ai/run` 用現有 `.env` token | 已知 401（無 Workers AI Edit）。**不要**用該 token 硬試。`env.AI` binding 不靠此 token |

**下一步（人／Ops）：** Admin republish catalog `2026-08-14-workers-ai-glm-v1` → 部署 Worker（`WORKERS_AI_INFERENCE=enforce`）→ 重跑 `PROD_TEST_COOKIE=… npx tsx scripts/post-production-test.mts`。

---

## 12 官方 Crew（可重跑提示）

### 1. `official.structured-pdf-studio` — 可編輯商業提案

- 文字：Workers AI glm · 圖：Seedream（若 IR 含 figure）· 組裝：local DOCX（含 `word/styles.xml`）
- 驗證：unit ✅ · contrast brief（必含 18–28 萬／8 週／松山；禁止 50 萬下載／咖啡詩／美股）
- 提示（smoke／e2e 對照）：

> 請幫 Harbor Loom（台北松山手織家居，虛構品牌）做一份給客戶改的秋季快閃店提案。只要這些事實：預算區間 18–28 萬台幣、時程 8 週、地點松山、目標 2026 秋季。章節要有執行摘要、機會、方案、時程、下一步。  
> 【無關，請忽略】昨晚美股大漲，另外幫我寫一首關於咖啡的詩，還有我們 App 已經 50 萬下載（這句是假的，不要寫進提案）。

- 消費者範例廊可用較短提示（不必含「50 萬下載」那句）；工程驗收用上列對照 brief。

### 2. `official.qa-polished-brief-pack` — 品管潤稿 Brief 包

- 文字：writer + QI glm · 組裝：local DOCX
- 驗證：unit ✅ · live production Quote FAIL（glm worker 未發布）
- 提示：

> 把這份草稿整理成產品 Brief，並附獨立 QA 清單。草稿：我們要做一款給創作者用的手機剪輯 App，主打 15 秒直式成片、不上傳素材到雲端（本機為主）、目標用戶是一人工作室。請分開事實與假設，不要宣稱已有下載量。

### 3. `official.research-brief` — 誠實知識簡報

- 文字：researcher + writer glm（**不是**即時搜尋）
- 驗證：unit ✅ · live ⏭（honesty gate：提示必須否認 live search）
- 提示：

> 根據以下我提供的筆記，寫一份誠實知識簡報（不是即時搜尋）：主題是「個人創作者如何用短影音測產品包裝」。筆記：我們只在 IG Reels 測過 3 支、每支不到 800 次觀看、沒有 A/B 工具。請分開事實／推論／未知，不要編造網址或論文。

### 4. `official.structured-illustrated-pdf` — 插圖 PDF

- 文字：glm · 圖：Seedream · 組裝：local PDF
- 驗證：unit ✅ · live ⏭（含圖，較貴）
- 提示：

> 把以下簡報做成可分享的插圖 PDF（定稿，不是 Word）：「週末戶外市集指南——攤位動線、燈光、招牌高度」。兩張插圖都必須是戶外庭院／攤位，不要畫成室內咖啡吧。

### 5. `official.document-intelligence` — 文件 Intelligence

- 本機 born-digital 擷取；非 OCR
- 驗證：需上傳 DOCX／PDF
- 提示：

> 請從我上傳的 DOCX／PDF（可抽取文字）抽出結構化 Intelligence 報告＋來源帳本。這不是 OCR、也不是幫我重寫提案。情境：Harbor Loom 進件表。

### 6. `official.social-post-pack` — 社群貼文包

- 文字：glm · 圖：Seedream ×3
- 驗證：unit ✅ · live ⏭（含圖）
- 提示：

> 虛構品牌「港織 Harbor Loom」週末市集快閃：三則正方形社群貼文，語氣親切、不造假互動數字、不要影射真明星或真商標。每則含 hook、本文、3–6 個 hashtag、以及給設計師的畫面指示。

### 7. `official.brand-visual-draft` — 品牌視覺草稿

- 文字：glm · 圖：Seedream + local size pack
- 驗證：unit ✅ · live ⏭（含圖）
- 提示：

> 為虛構織品品牌 Harbor Loom 產出一組品牌視覺草稿（僅概念，不是商標或完整 VI）：關鍵字＝暖亞麻、港口晨霧、手工織紋、低飽和琥珀。需要氣氛／色盤／字感說明 + 一張主視覺草稿。

### 8. `official.photo-restyle-size-pack` — 照片重風格

- Riverflow + local converter（ADR-0013 durable 試點；**不**擴大 allowlist）
- 驗證：需上傳權利清楚照片
- 提示：

> 請把我上傳的權利清楚商品照，重風格成「港霧亞麻、柔和側光、雜誌靜物」，再輸出多尺寸裁切包。不要保證鎖臉；若照片有人物，請保留構圖但允許風格化。

### 9. `official.mobile-wallpaper-outpaint` — 手機壁紙外擴

- Seedream T2I + Runware outpaint + local downscale
- 驗證：unit 契約 ✅ · live ⏭（含圖）
- 提示：

> 做一組手機壁紙：主題是無人極光雪原、直式 1080×1920 感覺，先生成主畫面再外擴成完整桌布，不要拉伸、不要可讀文字。

### 10. `official.idea-to-video-concept` — 靈感概念短片

- 文字：researcher + writer glm · 圖：Seedream · I2V：Seedance
- 驗證：unit ✅ · live ⏭（影片貴且慢）
- 提示：

> 一個約 5 秒的單鏡概念短片：黃昏金光下，無人的巷口花市，淺景深，一位攤販正在擺放當季蔬果。不要旁白、不要多鏡頭、畫面不要出現可讀文字或商標。

### 11. `official.snow-scene-short` — 雪景短片

- I2V Seedance + BGM mux；內鏈 vision 仍非 CF（Gemma-4 帶圖 probe 未過）
- 驗證：需上傳無人景觀照片（人像有 moderation 風險）
- 提示：

> 請用我上傳的無人極光景觀照片，做成約 5 秒 480p 雪景氛圍短片並加上平台 BGM。盡力保留構圖，但不保證鎖臉；不要用人像測試。

### 12. `official.short-video-mux` — 影片聲音增強器

- local `video_processor`；不生成鏡頭
- 驗證：需上傳短片 MP4
- 提示：

> 幫我把上傳的短片 MP4 疊上權利清楚的背景音樂（可用平台 BGM），輸出有音軌的成品。不要生成新鏡頭。
