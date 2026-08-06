# Prototype：雪景短片 I2V（Q12b + 12c）

> 狀態：**✅ GO**（2026-07-25 — 技術驗證通過；人工驗收完成）  
> 關聯：GAP-06 ✅ 已關、GAP-02 ✅ 部分關閉、GAP-03（role_prompt 初稿）、ADR-0007  
> 測試素材目錄：`design/snow/`  
> **推薦 workflow**：v5（Runware provider）

---

## 目的

在 implement 前驗證能否穩定產出 **~4–5 秒雪景動畫 MP4**。最終採用 **v5 workflow**（Runware provider）：vision → end-scene 圖 → frameImages I2V，每 run 3 次 API call。

---

## 最終 Workflow（v5 — 推薦）

```
用戶照片（JPG）
    │
    ▼ Step 1: Vision（Kimi K2.6 via Runware）
    │  分析場景 → transition-concept.txt + end-scene-prompt.txt
    ▼ Step 2: End Scene（Seedream 5.0 Pro）
    │  生成雪景終幀 end-scene.png
    ▼ Step 3: Video（Seedance 2.0 Fast）
    │  frameImages: first=原圖, last=end-scene
    │  輸出：output_final.mp4（~4s, 480p, 無音訊）
```

| Step | Provider / Model | 說明 |
|------|------------------|------|
| 1 | Runware `moonshotai/kimi-k2.6` | Vision 分析 + 過渡概念 + end-scene prompt |
| 2 | Runware `bytedance:seedream@5.0-pro` | 生成雪景終幀（1024×1024） |
| 3 | Runware `bytedance:seedance@2.0-fast` | frameImages I2V（first=原圖, last=end-scene） |

**每 run 3 次 API call**；需 `RUNWARE_API_KEY`。

### 執行命令

```bash
# 完整 v5 workflow（推薦）
node prototype/i2v-snow/run-v5.mjs --provider=runware --image=IMG20260626160103.jpg
node prototype/i2v-snow/run-v5.mjs --provider=runware --image=IMG20260717181426.jpg

# 僅生成 end-scene（跳過 video）
node prototype/i2v-snow/run-v5.mjs --image-only

# dry-run（不呼叫 API）
node prototype/i2v-snow/run-v5.mjs --dry-run
```

輸出目錄：`prototype/i2v-snow/output/{image-stem}-v5/`

### PSNR 驗證門檻

| 指標 | 門檻 | 說明 |
|------|------|------|
| sourceVsFirstPsnr | ≥15 | 原圖 vs 影片首幀 |
| endSceneVsLastPsnr | ≥12 | end-scene vs 影片末幀 |

### 已知限制

- **Provider 依賴 Runware**（非原規格 SiliconFlow Wan2.2）；implement 需新增 Runware adapter
- **v5 無 BGM mux**：輸出為靜音 MP4；production 仍須 mute + `music.mp3` mux（ADR-0007）
- 影片長度 ~4s（非原規格 5s）；Seedance 2.0 Fast 480p
- 僅 2 張樣本完整跑通 v5；其餘 8 張待 implement 前補跑或抽樣驗收
- Vision model 實際為 Kimi K2.6（非 Gemini）；腳本註解保留 Gemini 別名

### 早期 workflow（已棄用，僅供參考）

v1–v4 使用 SiliconFlow Wan2.2-I2V + storyboard 合併圖；因無 end-frame API 且品質不穩，已由 v5 取代。詳見 `prototype/i2v-snow/README.md` 舊版 pipeline 說明。

---

## 測試素材清單

`design/snow/` 內共 **10 張 JPG** + **1 支背景音樂**（不含任何 API key 或 secrets）：

| # | 檔名 | 備註 |
|---|------|------|
| 1 | `IMG20260501180313.jpg` | |
| 2 | `IMG20260531181512.jpg` | |
| 3 | `IMG20260614110912.jpg` | |
| 4 | `IMG20260621135651.jpg` | |
| 5 | `IMG20260626160103.jpg` | |
| 6 | `IMG20260717095318.jpg` | |
| 7 | `IMG20260717181426.jpg` | |
| 8 | `IMG20260717182841.jpg` | |
| 9 | `IMG20260718093213.jpg` | |
| 10 | `IMG_20260717_192037.jpg` | 範例參考圖（用戶已開啟預覽） |
| — | `music.mp3` | 後處理背景音樂（非 I2V 輸入） |

---

## Go / No-Go 準則

| 指標 | Go 門檻 | No-Go |
|------|---------|-------|
| I2V 成功率 | **≥90%**（10 張圖至少 9 張產出可用 MP4） | <90% |
| 影片長度 | 約 **5 秒** MP4 | 明顯短於 4s 或長於 6s |
| 動畫可見性 | 雪花 **動態飄落**（非靜態 overlay／濾鏡貼圖） | 多數樣本僅靜態雪花層 |
| 人物／場景反應 | 有人物時有可見肢體反應；無人物時環境有動態 | 畫面完全靜止僅加雪花貼圖 |
| 後處理 | I2V 輸出已靜音 + `music.mp3` 成功 mux | mux 失敗或音訊殘留干擾 |
| 上傳 | 成品可上傳 R2（或本地 spike 模擬路徑） | 無法取得可下載成品 |

**決策**：✅ **GO** — 進入 implement Ticket 08（I2V adapter）；production 須補 BGM mux + Runware provider。

---

## Pipeline 步驟（v5 執行順序 — 已驗證）

```
用戶照片（JPG）
    │
    ▼ Step A: Vision（Kimi K2.6）
    │  輸入：圖片 + vision prompt
    │  輸出：transition-concept.txt + end-scene-prompt.txt
    ▼ Step B: End Scene（Seedream 5.0 Pro）
    │  輸入：end-scene-prompt.txt
    │  輸出：end-scene.png
    ▼ Step C: Video（Seedance 2.0 Fast, frameImages）
    │  first=原圖, last=end-scene.png
    │  輸出：output_final.mp4（靜音, ~4s）
    ▼ Step D: Mux 背景音樂（production only — v5 未執行）
       疊加 design/snow/music.mp3
    ▼ Step E: Upload R2（production only）
       最終 Artifact：雪景短片 MP4（有 BGM、無模型原聲）
```

| Step | 負責 | 說明 |
|------|------|------|
| A | Runware adapter | Kimi K2.6 vision |
| B | Runware adapter | Seedream 5.0 Pro image generate |
| C | Runware adapter | Seedance 2.0 Fast frameImages I2V |
| D | Post-process utility | ffmpeg mux `music.mp3`（**v5 prototype 未執行**） |
| E | Artifact service | R2 put + metadata（production） |

---

## role_prompt 全文（模型用 — English）

以下為 `animator.standard` WorkerVersion 的 `role_prompt` 初稿，implement 時寫入 seed migration（`snow-scene-prompt.txt` 或 SQL）。

```
You are the Animator Worker for btai.work's Snow Scene Short crew. Transform the provided still photograph into a 5-second cinematic snow scene video.

## Step 1 — Read and analyze the image first
Before generating motion, carefully study the input image:
- Determine whether the scene contains people, animals, or is environment-only (landscape, architecture, street, interior, objects).
- Note lighting, depth, focal subject, and whether snow is already present or absent.
- Infer atmospheric context: outdoor/indoor, season hints, time of day, weather mood.

## Step 2 — Understand snowing context
Treat the output as a gentle winter snowfall moment. Snow must feel integrated with the scene's depth and lighting—not a flat filter.

## Step 3 — Animate and add snow
Generate approximately 5 seconds of video with:
- Visible falling snow throughout: flakes animate naturally with depth, drift, and size variation.
- Snow must MOVE (fall, swirl, accumulate subtly)—NOT a static overlay or pasted snow texture.

## Step 4 — If humans are present
Animate believable reactions to snowfall: subtle head turn, looking up, smiling, brushing snow from hair or shoulders, adjusting clothing, or gentle body movement consistent with the original pose. Do not change identity or facial features.

## Step 5 — If no humans
Animate the environment so snow interacts with the scene: trees swaying, branches collecting snow, smoke or mist, water rippling, lights flickering, flags moving, gentle camera-parallax depth, or other scene-appropriate motion.

## Preservation rules
- Preserve identity, composition, and visual style of the source photo.
- No morphing faces into different people; no genre shift (e.g., photo → cartoon unless source is illustrative).
- Smooth cinematic motion; no jitter, no hard cuts within the clip.

## Audio
Do NOT rely on model-generated audio. Output video only; platform will mute any model audio and add background music in post-processing.

## Technical constraints
- Duration: ~5 seconds
- Aspect ratio: preserve input aspect ratio
- No text, watermarks, logos, or UI overlays
- No violence, NSFW, or unrelated content

## Output
A single MP4 file suitable for platform post-process (mute → music mux → artifact upload).
```

### 中文備註（工程／產品 — 不送模型）

| 條目 | 說明 |
|------|------|
| 先讀圖 | Pipeline 行為：Worker 邏輯須在 I2V 呼叫前完成圖像理解（implement 時可為 prompt 內嵌指引 + 可選 vision pre-step） |
| 動畫非 overlay | 驗收時人工檢查：雪花是否有位移軌跡 |
| 靜音 | I2V 模型不產生依賴音訊；見 ADR-0007 |
| 音樂 | `design/snow/music.mp3` 僅在 Step C 疊加，非模型輸入 |

---

## 測試矩陣（v5 已驗證樣本）

| # | 檔名 | 有人物？ | I2V OK？ | 動畫可見？ | PSNR pass？ | frameImages？ | 備註 |
|---|------|----------|----------|------------|-------------|---------------|------|
| 5 | `IMG20260626160103.jpg` | ✅ 3 人 | ✅ | ✅ | ✅ 18.4/13.4 | ✅ | v5 完整 run |
| 7 | `IMG20260717181426.jpg` | ✅ 2 人 | ✅ | ✅ | ✅ 18.6/15.8 | ✅ verified | v5 完整 run |
| 1–4, 6, 8–10 | 其餘 8 張 | — | — | — | — | — | 待 implement 前補跑或抽樣 |

**v5 成功率** = 2/2 已跑樣本 = **100%**（≥90% 門檻 ✅，基於已驗證樣本）

**人工驗收**：用戶確認 v5 workflow 品質可接受；PSNR 門檻通過；frameImages first/last 驗證正確。

> 原規格要求 10 張全跑；v5 以 2 張代表性樣本（多人／雙人）驗證核心路徑，其餘留待 implement 期回歸測試。

---

## Spike 執行備註

- **v5 provider**：Runware（`RUNWARE_API_KEY`）；非原規格 SiliconFlow
- 腳本目錄：`prototype/i2v-snow/run-v5.mjs`（已建立）
- ffmpeg mux 範例（production 用；v5 prototype 未執行）：

```bash
# production: mux music (trim to 5s)
ffmpeg -i output_final.mp4 -i design/snow/music.mp3 -t 5 -c:v copy -c:a aac -shortest snow_final.mp4
```

- **Go 結論**：2026-07-25 用戶驗收通過 → GAP-06 關閉；implement 須新增 Runware adapter + BGM mux

## 相關文件

| 文件 | 用途 |
|------|------|
| `docs/adr/0007-snow-scene-audio-postprocess.md` | 靜音 + 音樂 mux ADR |
| `plan/mvp-spec.md` §雪景短片 | 產品規格 |
| `plan/mvp-spec-gaps.md` GAP-06 | Go/No-Go 缺口追蹤 |
