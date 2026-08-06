# 雪景短片：I2V 靜音 + 背景音樂後處理

狀態：accepted（2026-07-25）· **amended 2026-07-29**

## 決策

**雪景短片**（樣本 Crew）的成品 MP4 **不依賴 I2V 模型音訊**：

1. I2V 產出影片後視為 **靜音視覺軌**（Runware Seedance；**SiliconFlow I2V 已棄用**，勿再當生產路徑）。
2. 平台在 **video_processor Worker** 步驟疊加背景音樂：本機資產 `design/snow/music.mp3` → R2 鍵 **`platform/snow/music.mp3`**（`audio_asset_ref`）。
3. 最終 Artifact 為 **有 BGM、無模型原聲** 的 5 秒 MP4，寫入用戶 artifact R2。

音樂 mux **不屬於** animator AI 呼叫；由 Catalog Worker **`video_processor.utility.local`**（route `tool.video_processor`／skill **`skill.video.process`**／`operation=mux_audio`）經 SkillRunner 執行。雪景只是呼叫方；同一 Worker 服務 `official.short-video-mux`／未來 Edit Crew。

## Pipeline

```
照片 → Runware P-full（vision → Seedream → Seedance I2V, silent MP4）
    → skill.video.process mux_audio（video_processor Worker）
         audio_asset_ref = platform/snow/music.mp3
    → R2 Artifact
```

| 階段 | 負責 | 說明 |
|------|------|------|
| I2V | `animator.*`（snow sample） | Runware；`role_prompt` 不要求模型音訊 |
| Mute + Mux | **`video_processor.utility.local`** | Container／`VIDEO_PROCESSOR_HTTP_URL` ffmpeg；非雪景專用 helper |
| 儲存 | Artifact service | 用戶下載的為最終 mux 版本 |

## 理由

- I2V 模型音質不可控，且與「雪景氛圍」產品敘事不一致
- 固定 BGM 確保品牌體驗一致、可預覽、可替換（換 R2 資產即可，不必重跑 I2V）
- `role_prompt` 專注視覺動畫，降低模型多模態失敗面
- 與 PDF Crew 的 utility 後處理模式一致：**AI step 後接一等公民 local_tool Worker**

## 取捨

| 選項 | 取捨 |
|------|------|
| **靜音 + 固定 BGM via video_processor（採用）** | 一致體驗；需 Container／HTTP ffmpeg |
| Workers 內 ffmpeg.wasm | M2 gate **FAIL**（`worker/src/media/m2-gate.md`） |
| 使用 I2V 模型原聲 | 品質不穩；無品牌控制 |
| 用戶自選 BGM | MVP scope 外 |
| TTS／環境音 AI 生成 | 額外 Worker 與計價；Phase 2+ |

## 後果

- `animator` `role_prompt` 須寫明 silent output（見 `plan/prototype-snow-scene.md`）
- Runtime：`containers/video-processor` 或 local `VIDEO_PROCESSOR_HTTP_URL`；seed BGM：`npm run assets:seed:local`
- Credits：`tool.video_process.per_job`（R-card）；**不以** 硬編碼 `210_000` 為真相（見 ADR-0004／0008）
- ~~SiliconFlow mute+mux utility~~ → **superseded** by Runware silent I2V + video_processor Worker
- Task 11 gate：`npm run snow:e2e:smoke`（fail-closed／`--live`）；human：seed → `video-processor:server` → `npm run dev` → upload → download

## 相關

- ADR-0004（Credits）· ADR-0006（雙 Crew）· ADR-0008（R-card）
- `plan/prototype-snow-scene.md` · `containers/video-processor/README.md`
- `plan/mvp-spec.md` §雪景短片 · `tasks/todo.md` Task 7–8／11
