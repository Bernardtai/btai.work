# btai.work 官方 Base Worker、模型路由與 Credit 標準

## 文件狀態

- 文件版本：v1.0
- 更新日期：2026-07-24
- 狀態：MVP Product／Architecture Contract
- 關聯文件：
  - `docs/btai_work_credit_pricing_and_worker_rates.md`
  - `docs/btai_work_tech_stack_architecture.md`

---

## 一、核心決定

### 1.1 Base Worker 不是 Model Alias

官方 Base Worker 是一個完整工作角色，必須同時擁有：

- 穩定的標題、功能描述及標籤；
- versioned input／output schema；
- 預設 Prompt 及可修改的 Prompt control；
- capability、quality tier 及 `price_profile_key`；
- 角色專用 Self-Verification Loop；
- 預設輸出格式、尺寸、解析度、數量或長度；
- 可讓用戶複製的設定範圍。

模型只是 server-side route。模型數量與 Worker 數量沒有一對一關係：

- 同一個模型可支援作家、文案筆手、摘要員等多個角色；
- 同一角色可有 Standard／Advanced 兩個官方 Worker；
- 只有模型帶來可理解的品質、速度、格式或成本差異時，才建立新的 Worker tier；
- 只新增 model ID，不應自動製造一個沒有獨立角色價值的 Worker。

### 1.2 Base Worker 與 Custom Worker

| 項目 | 官方 Base Worker | 用戶 Custom Worker |
|---|---|---|
| 建立者 | btai.work | 用戶由 Base Worker 複製 |
| 修改 | 官方發新 version | 擁有者可修改 draft，再發 immutable version |
| Prompt | 官方標準 Prompt | 可覆寫／追加 |
| I/O | 官方安全範圍 | 可在 Base Worker 允許範圍內調整 |
| 可見性 | 公開模板 | 預設 private |
| 單獨出售 | 不適用 | 不可 |
| 放入 Crew 出售 | 可以 | 可以 |
| 社區評分 | 沒有 | 沒有；評分屬於 Crew version |

買家購買 Crew license 後可執行其中的 Custom Worker，但不會取得作者的 private Prompt 或可編輯 Worker definition。

---

## 二、標準 Worker Contract

每個 Worker version 至少保存：

```json
{
  "worker_id": "official.graphic_designer.standard",
  "base_worker_id": null,
  "owner_type": "official",
  "visibility": "public_template",
  "title": "平面設計師",
  "description": "根據 brief 製作可交付的平面視覺。",
  "tags": ["設計", "圖片", "品牌"],
  "capability": "image_generation",
  "route_tier": "standard",
  "price_profile_key": "image_generate",
  "prompt_version": "1",
  "input_schema_version": "1",
  "output_schema_version": "1",
  "verification_policy_version": "1",
  "allowed_overrides": [
    "title",
    "description",
    "tags",
    "prompt_appendix",
    "output.format",
    "output.aspect_ratio",
    "output.width",
    "output.height",
    "output.count"
  ]
}
```

### 2.1 共用輸入結構

所有 Worker 接收一個 envelope：

```json
{
  "brief": "用戶要求",
  "assets": [],
  "references": [],
  "constraints": {},
  "output": {},
  "locale": "zh-HK"
}
```

未用到的欄位可為空，但不可接受未驗證的任意 provider parameter。

### 2.2 共用內部輸出結構

Provider 原始輸出先轉成內部 `WorkerResult`，驗證通過後才成為 Artifact：

```json
{
  "status": "candidate",
  "artifact_candidates": [],
  "structured_output": {},
  "usage": {
    "provider_unit": {},
    "estimated_credits": 0,
    "reserved_credits": 0,
    "actual_credits": 0
  },
  "verification": {
    "schema_valid": false,
    "checks": [],
    "score": 0,
    "decision": "pass"
  }
}
```

`structured_output` 是 server-side contract，不等於把 chain-of-thought 暴露給用戶。只保存檢查結果、可審計理由碼及必要摘要，不要求模型輸出隱藏推理。

---

## 三、Self-Verification Loop

所有 Worker 使用同一狀態機，但每個角色有不同 checks：

1. `preflight`：檢查 input schema、檔案、大小、權限及 output 選項。
2. `generate`：按固定 Model Route snapshot 執行。
3. `normalize`：把 provider output 轉成標準 Artifact candidate。
4. `verify`：執行確定性檢查，再按需要執行角色專用 AI judge。
5. `repair_once`：只有錯誤可修復且 repair Credit 已在 Quote 內預留才重試一次。
6. `finalize`：通過後保存 Artifact、實際 usage 及 Credit settlement。
7. `fail_closed`：無法通過便回傳結構化錯誤，不把不合規 candidate 當完成品。

規則：

- 格式、尺寸、頁數、duration、JSON Schema 等先用 deterministic validator，不浪費 LLM；
- AI judge 必須是明確的獨立計價 step，或已由該 Profile 的 verification allowance 覆蓋；
- 不允許無限 self-retry；
- 原始 usage、每次 attempt、check result 及 failure reason 必須可對帳；
- 用戶只看到「已驗證／需要修改／失敗」及可理解原因。

---

## 四、Credit 統一標準

### 4.1 用戶顯示

前台不顯示 token、provider USD、bytes 或模型內部單位，只顯示：

- 執行前：`預計 Credits`、`最高預留 Credits`；
- 執行後：`實際消耗 Credits`、`已釋放 Credits`；
- Crew：各 Worker step 的 Credit breakdown 及總數。

### 4.2 標準 Price Profiles

| Profile | 計量 | 標準 Credits |
|---|---|---:|
| `text_fast` | 每 1K input／output | 100／210；minimum 500 |
| `text_advanced` | 每 1K input／output | 1,300／2,600；minimum 2,000 |
| `coding_standard` | 每 1K input／output | 650／2,800；minimum 2,000 |
| `image_generate` | 每張 output | 15,000 |
| `image_edit` | 每張 edited output | 30,000 |
| `video_5s` | 每 5 秒 output block | 210,000 |
| `speech_standard` | 每 1K UTF-8 input bytes | 5,200 |
| `ocr_page` | 每頁 | 25,000 |
| `utility_included` | 本機確定性處理 | 0 AI Credits |

任何 planned model 的 provider 成本若無法落在以上 ceiling，必須建立新的 versioned High-End Profile，不可偷偷提高現有 Worker 價格。

### 4.3 估算與實際使用

- 文字：首次執行前用 tokenizer；未知 tokenizer 用 calibration suite 的 p95 誤差加 safety buffer。
- 圖片／影片／語音／OCR：按 provider 可預測單位估算。
- 新 route 上線前先跑固定 calibration suite；不能用真實用戶的第一次執行作無上限試價。
- Provider 回傳後保存實際 token／張／秒／頁，轉換為 integer Credits，再 settle。
- 歷史估算誤差只調整之後的 safety factor；不可改動已確認 Quote 的單價。

---

## 五、目前 Model Route 對照

以下只列 server config 中已存在的模型；API key 及 secrets 不屬於本文件。

| Route Slot | 狀態 | Primary | Fallback／降級 | 說明 |
|---|---|---|---|---|
| `text.standard` | Active candidate | `deepseek-ai/DeepSeek-V4-Flash` | 無高價 fallback | Standard 文字角色 |
| `text.advanced` | 需新增獨立 env slot | `deepseek-ai/DeepSeek-V4-Pro` | Flash 可降級 | 不應只放在 Standard fallback |
| `coding.standard` | Active candidate | `moonshotai/Kimi-K2.7-Code` | `Qwen/Qwen3-Coder-30B-A3B-Instruct` | 程式及嚴格 JSON |
| `image.generate.standard` | Active candidate | `Qwen/Qwen-Image` | `Kwai-Kolors/Kolors` | 圖片生成 |
| `image.edit.standard` | Active candidate | `Qwen/Qwen-Image-Edit-2509` | `Qwen/Qwen-Image-Edit` | 圖片修改 |
| `video.text.standard` | 設定需修正 | `Wan-AI/Wan2.2-T2V-A14B` | 無 | T2V 不可作 I2V fallback |
| `video.image.standard` | 設定需修正 | `Wan-AI/Wan2.2-I2V-A14B` | 無 | 需獨立 I2V env slot |
| `speech.standard` | Active candidate | `fnlp/MOSS-TTSD-v0.5` | `FunAudioLLM/CosyVoice2-0.5B` | 配音 |
| `ocr.standard` | Active candidate | `deepseek-ai/DeepSeek-OCR` | `PaddlePaddle/PaddleOCR-VL-1.5` | OCR／版面擷取 |

`Active candidate` 表示已有 model ID，不代表已完成 provider rate、品質、健康及 ceiling test。只有 route snapshot 驗證通過後才可在 production 標記 Active。

OpenRouter 目前已有 research、general、coding、image、video-to-text 及 voice model slots，可作獨立 provider routes；在價格及能力測試前不可自動成為 SiliconFlow fallback。

---

## 六、官方 Base Worker 清單

### 6.1 文字、管理與開發

| Worker ID／標題 | 狀態／Route | Profile | 預設輸入 → 輸出 | 專用驗證 |
|---|---|---|---|---|
| `commander.advanced` 指揮官 | MVP／`text.advanced` | `text_advanced` | 16K brief → 4K Execution Plan JSON | step schema、依賴無循環、每步有 Worker、input mapping 及完成條件 |
| `writer.standard` 作家 | MVP／`text.standard` | `text_fast` | 16K brief → 4K MD／TXT | 語言、章節、字數範圍、禁用內容、結尾完整 |
| `writer.advanced` 高級作家 | Planned tier／`text.advanced` | `text_advanced` | 64K references → 8K MD／TXT | Standard checks + 人物／設定一致性、引用與長文連貫性 |
| `copywriter.standard` 文案筆手 | MVP／`text.standard` | `text_fast` | 8K brief → 2K JSON + copy | 必填 CTA、平台字數、品牌詞、claim／禁詞檢查 |
| `translator.standard` 翻譯員 | MVP／`text.standard` | `text_fast` | 16K text → 4K TXT／MD | 目標語言、數字／專名保留、缺段、格式對齊 |
| `summarizer.standard` 摘要員 | MVP／`text.standard` | `text_fast` | 64K text → 2K MD／JSON | 摘要長度、關鍵項覆蓋、引用來源存在、不得新增無來源事實 |
| `researcher.advanced` 研究員 | MVP limited／`text.advanced` | `text_advanced` | 64K supplied sources → 4K report | 每個引用可追溯、URL／asset 存在、事實與觀點分開、日期標記 |
| `data_analyst.advanced` 數據分析師 | MVP／`text.advanced` | `text_advanced` | CSV／JSON + 64K context → report JSON／MD | 欄位 schema、計算重算、單位、空值、結論可由數據支持 |
| `developer.standard` 程式開發員 | MVP／`coding.standard` | `coding_standard` | 16K spec／files → 4K patch／code | 語法／schema、允許路徑、測試結果、不得輸出 secret |
| `prompt_director.standard` Prompt 導演 | MVP／`text.standard` | `text_fast` | 4K brief → 2K Prompt JSON | target capability schema、必要欄位、長度、安全詞及變數完整 |
| `quality_inspector.standard` 質檢員 | MVP／`text.standard` | `text_fast` | Artifact + contract → Verification JSON | JSON Schema、rubric 完整、pass／repair／fail 理由碼 |
| `quality_inspector.advanced` 高級質檢員 | Planned tier／`text.advanced` | `text_advanced` | Multi-artifact → Verification JSON | 跨步一致性、品牌規範、證據引用及風險分級 |

### 6.2 圖片與設計

| Worker ID／標題 | 狀態／Route | Profile | 預設輸入 → 輸出 | 可選輸出／專用驗證 |
|---|---|---|---|---|
| `graphic_designer.standard` 平面設計師 | MVP／`image.generate.standard` | `image_generate` | Prompt／reference → 1 image | JPG／PNG／WebP；預設 PNG 1024×1024；比例、尺寸、1–4 張；驗證 decode、MIME、width／height、檔案大小、基本安全 |
| `image_editor.standard` 圖片修圖師 | MVP／`image.edit.standard` | `image_edit` | 1 image + edit brief → 1 image | JPG／PNG／WebP；驗證輸入可讀、輸出尺寸、alpha／色彩模式、修改區域存在 |
| `graphic_designer.advanced` 高級平面設計師 | Planned／新 high-end image route | 待 ceiling test | Prompt／references → 1–4 images | 預計對應 Nano Banana／Image 2 類 route；正式 model ID、provider 及價格未確認前 disabled |
| `brand_designer.advanced` 品牌設計師 | Planned／high-end image + text | 待建立 Crew-like compound pricing | Brand brief → visual set + guideline | 跨圖片色彩、logo safe area、字體／品牌一致性；若包含多 Worker 應實作官方 Crew，不偽裝單一 Worker |
| `designer_3d.standard` 3D 設計師 | Planned／無已確認 route | 待建立 `model_3d` | Prompt／reference → GLB | GLB／GLTF／OBJ；驗證 mesh、材質、貼圖引用、polygon／檔案大小、preview render |

圖片尺寸規則：

- 預設使用 provider 已驗證的原生尺寸；`1024×768` 只有在 route 原生支援時才可選。
- 如果 provider 只支援固定比例，UI 顯示比例而不是承諾任意 resolution。
- 本機 resize／crop／format conversion 使用 `utility_included`；放大模型如有 provider 成本則建立獨立 Profile。

### 6.3 視頻、動畫與語音

| Worker ID／標題 | 狀態／Route | Profile | 預設輸入 → 輸出 | 可選輸出／專用驗證 |
|---|---|---|---|---|
| `video_director.advanced` 視頻導演 | MVP／`text.advanced` | `text_advanced` | Brief／assets → Shot Plan JSON | 5／10／15 秒目標；驗證總時長、shot schema、asset mapping、連續性及生成可行性 |
| `video_generator.standard` 視頻生成師 | MVP after env fix／`video.text.standard` | `video_5s` | Prompt → 5 秒 video | MP4；5／10／15 秒、比例、provider 支援解析度；驗證 container、codec、duration、width／height、無黑幀／損毀 |
| `animator.standard` 動畫師 | MVP after env fix／`video.image.standard` | `video_5s` | Image + motion brief → 5 秒 video | MP4；驗證輸入比例、duration、codec、首幀相似度及損毀 |
| `animator.advanced` 高級動畫師 | Planned／新 high-end video route | 待 ceiling test | Prompt／image → video | 預計對應 SeedDance 2.0 類 route；正式 ID、provider、秒數及價格未確認前 disabled |
| `video_editor.utility` 影片剪接師 | MVP／local utility | `utility_included` | Clips + timeline → MP4 | 驗證所有 clip、timeline duration、codec、音軌及輸出可播放 |
| `voice_actor.standard` 配音員 | MVP／`speech.standard` | `speech_standard` | Text → audio | MP3／WAV；聲線、語速；驗證 container、sample rate、duration、非靜音及文字覆蓋 |
| `video_transcriber.standard` 視頻轉錄員 | Planned／OpenRouter V2T route | 待建立 | Video／audio → timed transcript | JSON／SRT／VTT；驗證 timestamp 單調、duration 範圍、語言及字幕格式 |

### 6.4 文件、搜尋與工具

| Worker ID／標題 | 狀態／Route | Profile | 預設輸入 → 輸出 | 可選輸出／專用驗證 |
|---|---|---|---|---|
| `document_ocr.standard` OCR 文件處理員 | MVP／`ocr.standard` | `ocr_page` | PDF／JPG／PNG → Structured Document JSON | JSON／MD／TXT；驗證頁數、reading order、bounding box、空頁、表格及 confidence |
| `document_analyst.advanced` 文件分析員 | MVP compound step | `ocr_page` + `text_advanced` | Document → report | OCR 與分析分開報價；驗證引用頁碼、結論可追溯及敏感資料規則 |
| `document_compiler.utility` 文件編譯師 | MVP／local utility | `utility_included` | Files → document | PDF／DOCX／MD；驗證可開啟、頁數、連結、字型及 manifest |
| `web_researcher.standard` Web 爬蟲師 | Planned／Firecrawl-like service + `text.fast` | 待建立 `web_fetch` + text | URLs／query → Source Bundle JSON | robots／allowlist、HTTP 狀態、去重、內容 hash、擷取時間、來源 URL |
| `web_researcher.advanced` 高級 Web 研究員 | Planned／search service + `text.advanced` | 待建立 | Query → cited report | 多來源交叉驗證、引用可追溯、來源新鮮度、重複及衝突標記 |
| `format_converter.utility` 格式轉換員 | MVP／local utility | `utility_included` | Supported file → converted file | MIME、magic bytes、可開啟、尺寸／頁數及輸出 manifest |

爬蟲不是單純換一個 LLM。搜尋／擷取服務負責取得及清理網頁，LLM 只負責抽取、分析與寫作；兩者要分開記錄 usage、失敗及 Credits。

---

## 七、Prompt Control

每個 Base Worker Prompt 分成四層：

1. `platform_policy`：安全、資料處理、輸出 contract；用戶不可修改。
2. `role_prompt`：官方角色標準；複製後不可刪除必要約束。
3. `user_prompt_appendix`：用戶可新增／覆寫風格與行為。
4. `task_input`：每次任務內容。

可修改：

- Worker 標題、描述、標籤；
- 語氣、風格、受眾、品牌規則；
- 合法範圍內的輸入／輸出選項；
- 自訂欄位及 Prompt appendix。

不可修改：

- platform safety policy；
- Credit 計算；
- model ID／provider parameter；
- 最大 hard cap；
- validation bypass；
- secret、其他用戶資料或 Marketplace 作者的 private Prompt。

Prompt 每次發布建立新 version；進行中的 Task 固定使用 Quote 時的 Prompt version。

---

## 八、Crew Marketplace 與推薦

### 8.1 公開 Crew Listing

每個 immutable Crew version 顯示：

- 標題、描述、標籤、作者及版本；
- Worker steps 及可公開的功能摘要；
- 代表作品／展示 Artifact；
- 用標準 sample input 算出的流程基本 Credits；
- 每次實際輸入重新計算的預計／最高 Credits；
- 社區平均評分、評分數；
- 成功調用次數；
- 更新日期及 license fee。

只有完成該 Crew Task 的用戶可評分，同一 Task 只可有一個 active rating。

### 8.2 內部 Crew Quality Score

`crew_quality_score` 只供指揮官及推薦系統使用，不直接當成星級展示。初始訊號：

- 30% 驗證通過率；
- 20% Task 成功率；
- 15% 低重試率；
- 15% 可信社區評分；
- 10% 低退款／投訴率；
- 10% 近期有效性。

新 Crew 使用 Bayesian prior／最少樣本門檻，避免少量五星直接超越有大量成功記錄的 Crew。作者不能修改分數，Admin 的人工處理必須有 audit log。

---

## 九、上線次序

1. 修正 `.env`：Advanced Text、T2V、I2V 獨立 slot，`FALLBACK` 正確拼字。
2. 建立 Worker／Worker Version／Prompt／I/O Schema／Verification Policy schema。
3. 實作 Quote 前估算、Route snapshot、實際 usage settlement。
4. 先上線文字、Coding、圖片、圖片修改、視頻導演、T2V、I2V、語音、OCR 及 Utility Workers。
5. 加入 Custom Worker clone／private version／Crew packaging。
6. 加入 Crew 展示、完成後評分、調用統計及內部推薦分。
7. 最後才接入 Firecrawl 類服務、High-End 圖片／視頻及 3D provider；每項先完成成本與 Self-Verification golden tests。

---

## 十、Definition of Done

一個新 Base Worker 只有在以下條件全部完成後才可標記 Active：

- 標題、描述、標籤及角色邊界已審核；
- input／output JSON Schema 及 UI controls 已版本化；
- 預設 Prompt、allowed overrides 及安全層已版本化；
- deterministic checks 及需要的 AI checks 已實作；
- primary／fallback 均通過 capability、健康、格式及 ceiling tests；
- calibration suite 已保存 estimate／actual／error；
- Credit Quote、reserve、settle、release golden tests 通過；
- 至少一個成功、格式錯誤、provider 失敗、verification fail 測試；
- Worker Card 不顯示 token／provider 成本／社區評分；
- Custom Worker clone 及 Crew 封裝不會洩漏 private Prompt。
