# Social link → transcript Worker（研究）

> **性質**：研究＋產品／架構建議；**不實作** production scraper／yt-dlp／社群下載。  
> **日期**：2026-07-29  
> **前置**：[youtube-transcript-skills.md](./youtube-transcript-skills.md)（§7 youtube-full／TranscriptAPI；§2–§6 合規）  
> **產品架構**：[plan/tool-skills-platform.md](../../plan/tool-skills-platform.md)（SkillRunner；P3+ 閘門）  
> **索引**：[skills-to-tools-possibilities.md](./skills-to-tools-possibilities.md)

**問題**：能否做一個 btai **Worker**——用戶貼**社群連結**→回**逐字稿**？後端是否可走 `youtube-full` 同類流程？

**Grill 鎖定（YT）**：產品＝**YouTube URL only**；caption（TranscriptAPI）→ 失敗則 audio-only + `x-ai/grok-stt-1.0` → cleaner；Credits **1000–20000／link**；用戶自負 ToS／版權。見 [proposed-workers Decision B](./proposed-workers-research-yt-img2threejs.md) 與 plan **Grilled decisions**。

**一句答案**：`youtube-full` = agent 用 `curl` 打 **TranscriptAPI（僅 YouTube）**；技術上可改編成 SkillRunner `worker`+`fetch`。**不要**做成「任意社群 URL 萬能 scraper」。產品政策以 **Grill 鎖定**為準（YouTube URL only＋caption→STT）；其他平台預設拒。

---

## 1. youtube-full 實際怎麼運作（一手來源）

| 欄位 | 事實 |
|------|------|
| **來源** | [ZeroPointRepo/youtube-skills](https://github.com/ZeroPointRepo/youtube-skills) · `skills/youtube-full/SKILL.md` v1.5.0 |
| **本質** | Agent Skills **說明書**（prompt + curl recipe）；**不是**可部署的 CF Worker／Container 映像 |
| **後端** | [TranscriptAPI.com](https://transcriptapi.com) REST（README：**No yt-dlp**、無 headless、無 binary） |
| **金鑰** | `TRANSCRIPT_API_KEY`（`sk_…`）；signup OTP 流程見 skill `references/auth-setup.md` |
| **必備 header** | `Authorization: Bearer …` **＋** 非空 `User-Agent`（缺 UA → Cloudflare **403 / 1010**） |
| **OpenAPI** | https://transcriptapi.com/openapi.json |

### 1.1 端點與成本（skill 原文）

| 能力 | Endpoint（v2） | TranscriptAPI credits |
|------|----------------|------------------------|
| Transcript | `GET /api/v2/youtube/transcript` | **1** |
| Search | `/youtube/search` | 1 |
| Channel resolve／latest | `/channel/resolve`、`/channel/latest` | **free** |
| Channel videos／search | `/channel/videos`、`/channel/search` | 1／page 或 1 |
| Playlist | `/playlist/videos` | 1／page |

**Transcript 參數**：`video_url`（URL 或 11-char id）、`format=json|text`、`include_timestamp`、`send_metadata`。

**JSON 形狀（skill 範例）**：

```json
{
  "video_id": "dQw4w9WgXcQ",
  "language": "en",
  "transcript": [{ "text": "...", "start": 18.0, "duration": 3.5 }],
  "metadata": { "title": "...", "author_name": "...", "author_url": "..." }
}
```

**不做**：影音上傳管理、留言、本機 Whisper、**非 YouTube 平台**。

### 1.2 Terms 重點（客戶責任未消失）

[TranscriptAPI Terms](https://transcriptapi.com/terms)（Last Updated: May 29, 2026）：

- 自承 **獨立服務、非 YouTube／Google 關聯**。
- **「transcript data is sourced from YouTube and subject to YouTube's terms and applicable copyright laws.」**
- Acceptable use：不得違法、侵權、濫用自動化等；**resell／redistribute 需明示授權**。
- 服務可用性受 **YouTube 變更**影響（「as is」）。

**產品含義**：換成 HTTP provider **不**等於 Google 允許 scrape；btai 仍須自訂產品政策＋法務，且對終端用戶標示版權責任。

### 1.3 與「安裝 skill 進產品」的關係

| | Agent `youtube-full` | btai SkillRunner |
|--|----------------------|------------------|
| 觸發 | LLM 讀 SKILL 後自由 curl | `run(skill_id, input, config)` |
| 範圍 | transcript＋search＋channel＋playlist | **只鎖 transcript**（search 屬 research Crew） |
| 金鑰 | 用戶本機 env | 平台 secret（或 Later BYOK） |
| Runtime | 任意有網環境 | **Workers `fetch`** 即可（無需 Container） |

→ **Adapt API 契約**；**Reject** drop-in SKILL.md。細節見 [youtube-transcript-skills.md §7](./youtube-transcript-skills.md)。

---

## 2. Python 能否做出同類管線？

| 路徑 | 能否「拿到字幕」 | 在 Cloudflare 上 | 建議 |
|------|------------------|------------------|------|
| **A. `requests` → TranscriptAPI**（等同 youtube-full） | ✅（依賴上游） | ✅ Workers 或 Container 皆可；**Worker 更輕** | Phase 1 首選實作形態 |
| **B. `youtube-transcript-api`（直連 timedtext）** | ✅ 本機常可 | ❌／脆弱：雲端／資料中心 IP **429／擋**（上游 README 也賣「繞過雲端 IP」） | **不建議**當 SaaS 主路徑 |
| **C. Container + `yt-dlp --skip-download --write-subs`** | ✅ 有時 | ✅ Container＋Queue 技術可行 | 運維＋ToS **高風險**；僅法務例外 |
| **D. Container + yt-dlp 下載影音 + Whisper／STT** | ✅ | ✅ 但重、貴、慢 | **產品預設拒絕**（對齊既有 `media_transcriber` 拒 URL） |
| **E. 官方 YouTube Data API `captions.download`** | ✅ **僅自有／有 edit 權** | ✅ Worker＋OAuth | 合規窄門；**不能**任意公開連結 |

**結論**：Python **可以**複製「字幕 JSON」結果；在 CF 上**值得做的**是 **HTTP provider client**（A），不是重寫一套直連 scraper（B）或把 yt-dlp 當預設（C/D）。

---

## 3. 平台分開談（不要假裝一個 scraper 通吃）

### 3.1 YouTube

| 維度 | 現實 |
|------|------|
| 官方字幕 API | `captions.download` 需 OAuth＋**edit 權**；任意公開片 → 403（[docs](https://developers.google.com/youtube/v3/docs/captions/download)） |
| Developer Policies | **禁止 scrape** YouTube Applications／取得 scraped data（[policies](https://developers.google.com/youtube/terms/developer-policies)） |
| 第三方 caption API | TranscriptAPI 等：技術穩、Workers 友善；**ToS 灰區仍在** |
| CORS | 瀏覽器直打 YT／第三方常被擋；**應由 Worker 代打**（btai 本來就是後端 execute） |
| 脆弱點 | 無字幕、age-gate、地區、直播、會員、IP／rate limit、上游改版 |

### 3.2 Facebook／Instagram

| 維度 | 現實 |
|------|------|
| 官方 | Graph API 偏**自有／商業資產**；**無**「貼任意公開 Reel 連結拿字幕」的產品友善 API |
| ToS | 禁止未授權自動化蒐集；執法／偵測強（尤其 IG） |
| 爬蟲／下載 | 登入牆、動態打包、DRM／CDN 簽名 URL、常改；**SaaS 維護地獄** |
| 產品建議 | **不做**連結抓取；用戶**下載／匯出後上傳** → `media_transcriber`／`transcript_cleaner` |

### 3.3 TikTok

| 維度 | 現實 |
|------|------|
| 官方 | Research API 等偏**學術／資格審核**；非通用「任意連結轉寫」 |
| 爬蟲 | 強烈反自動化；第三方「transcript API」同屬灰區轉售 |
| 產品建議 | **不做**預設 scraper；上傳路徑；若未來接官方能力再開 ADR |

### 3.4 X（Twitter）

| 維度 | 現實 |
|------|------|
| 官方 | API 分級昂貴／限流；ToS **明示禁 scrape**（以官方 API 為準） |
| 影音字幕 | 無穩定「公開任意影片字幕」產品 API 可當 MVP |
| 產品建議 | 上傳；或極窄官方 API 用例（非本期） |

**跨平台第三方「一 API 打盡」**（市面 Captapi／SocialKit 等）：工程上像 TranscriptAPI 擴大版，但 **每平台 ToS／版權責任仍落在 btai**；不因「有 REST」變合規綠燈。建議 **永不**在未法務批准前當預設 Worker。

---

## 4. 方案比較（A–E）

| Approach | Pros | Cons | CF fit | Legal |
|----------|------|------|--------|-------|
| **A** TranscriptAPI／youtube-full-style REST（不下片） | 輕；JSON segments；無 binary；與 skill 生態一致 | 上游依賴；resell 條款；YT ToS 灰；僅 YT | **Worker `fetch`**＋Queue（長片可選） | 灰；需政策＋法務 |
| **B** yt-dlp／Python Container（subs 或 download+STT） | 可控；可 fallback STT | IP／破解軍備；映像重；失敗模式多 | Container＋Queue | **高風險** |
| **C** Official YouTube Data API OAuth（自有片） | 合規敘事乾淨 | 僅自有；quota 重（download ~200 units）；OAuth UX | Worker＋token store | **窄門合規** |
| **D** 用戶上傳 only＋`media_transcriber`＋可選 LLM cleanup | 已對齊 stub；隱私清楚；無 scrape | 用戶多一步；無「貼連結」魔法 | 既有 SkillRunner | **推薦 MVP** |
| **E** Hybrid：試 caption API → 否則拒／請上傳；LLM 清理／翻譯 | UX 誠實；成本可控；可 feature-flag | 產品文案要準；仍要決定是否開 A | A 或 C＋D 鏈 | **推薦產品政策** |

---

## 5. 建議：產品政策＋分階段架構（對齊既有 btai）

### 5.1 產品政策（建議鎖）

1. **預設文案**：不承諾「貼任意社群連結就有稿」。  
2. **Allowlist**：若開連結，**僅** `youtube.com`／`youtu.be`（嚴格 SSRF／host 檢查）。  
3. **FB／IG／TikTok／X 連結**：明確 **reject**＋引導上傳（與 `skill.media.transcribe` 現況一致）。  
4. **不代管 cookies**、不自動 proxy 軍備競賽、不 playlist 整包下載當「轉寫」。  
5. **LLM 允許**：清理／翻譯／講者標籤走既有 AI／cleaner 鏈並 **Credits 計費**（見 §6）。

### 5.2 分階段

```
Phase 0（現況／MVP）
  上傳 SRT|VTT|text → skill.transcript.cleanup
  上傳影音 → skill.media.transcribe（stub→STT；拒 source_url）
  ❌ 社群 URL

Phase 1（P3+；政策＋法務後）— YouTube-only
  選一主路徑（二擇一或並存 feature flag）：
    1a) managed caption provider（TranscriptAPI-style）→ worker adapter
    1b) Google OAuth + captions.download（自有片）
  成功 → skill.transcript.cleanup → R2
  失敗（無字幕／擋／404）→ 明確錯誤 + 導向 Phase 0 上傳
  可選：AI clerk 翻譯／摘要（另 Quote）

Phase 2+ — 其他社群
  預設：不做 scraping
  例外僅：官方 API 產品化（ADR）或用戶匯出檔
  第三方「全社群 transcript API」→ 法務書面批准前不做
```

### 5.3 CF／btai 架構草圖（Phase 1a）

對齊 `plan/tool-skills-platform.md`：SkillRunner ≠ ProviderRegistry（生成式）；caption HTTP 屬 **skill provider／adapter**，**不要**塞進 Runware／OpenRouter。

```
HTTP Execute（Catalog: youtube_transcriber.utility.*）
  → Quote／Reserve（flat 或 provider 成本卡）
  → Queue（可選；transcript 常 < 幾秒可同步）
  → SkillRunner.run("skill.link.youtube_transcript")
       ├─ validate: host allowlist、video_id、lang
       ├─ fetch TranscriptAPI（Bearer + User-Agent: btai-work/…）
       └─ normalize → segments JSON artifact
  → SkillRunner.run("skill.transcript.cleanup")   // 已存在 · 2 cr
  → [optional] ProviderRegistry AI clerk：translate／diarize labels
  → Capture／Release；失敗 Release
```

| 元件 | 角色 |
|------|------|
| **SkillRunner** | 主執行；registry skill |
| **Queue** | 尖峰／重試／與 TaskStep 對齊 |
| **Containers** | Phase 1a **不需要**；僅若選 B（不建議） |
| **ProviderRegistry** | **僅**可選 LLM 步驟；非字幕抓取 |
| **Credits** | flat utility＋可選 AI ×2／$12/1M（§6） |

**Catalog 命名**：`youtube_transcriber.*`（誠實）；避免 `social_transcriber`／`link_transcriber` 暗示 FB／IG。

---

## 6. Credits 草圖（含 LLM）

常數（[worker-catalog.schema.md](../../plan/worker-catalog.schema.md)）：**MARKUP = 2**；**$12 → 1M Credits**。

非 token：`credits = round2(usd_cost × 2 × (1_000_000 / 12))`。

### 6.1 Caption-only（TranscriptAPI 例）

| 假設 | 數值 |
|------|------|
| 上游 | Starter ≈ **$5／1000** API credits → **~$0.005／transcript**（粗估；top-up 可能更高） |
| 公式價 | `0.005 × 2 × (1e6/12)` ≈ **833 Credits／成功抓取**（偏貴；應用 **provisional flat** 或議價後重 bake） |
| 實務建議 | Catalog 先設 **provisional flat**（例 50–150 cr／job，依真實 invoice 調）；失敗 **不 Capture** |
| 鏈上 cleaner | 另 **2 cr**（既有 `transcript_cleaner`）或 bundle 進同一 Worker rate card |

### 6.2 OAuth 自有片（C）

- 上游 Google quota（非直接 $）；以 **flat utility**（例 20–50 cr）＋運維成本估算即可。  
- 無第三方 per-call invoice 時勿硬套 TranscriptAPI 數字。

### 6.3 上傳 STT（Phase 0／D）

- 既有：`media_transcriber` **2 cr／15s**（catalog）；接真 STT 後依 provider `$/min` 用 ×2 公式重 bake。

### 6.4 LLM 何時用、怎麼收

| 用途 | 建議 skill／route | 計費 |
|------|-------------------|------|
| 標點／去口癖／markdown 結構 | **`skill.transcript.cleanup` 優先**（確定性） | flat 2 cr |
| 翻譯、摘要、講者標註、章節 | **AI Worker／clerk** via ProviderRegistry | token 卡：`usd/M × 2 × (1e6/12) / 1000` → Credits／1k |
| 無字幕時「幻覺補稿」 | **不做** | — |

**Skill 鏈（推薦）**：

```
[optional caption fetch] → transcript_cleaner → [optional AI polish/translate]
```

勿在 caption adapter 內重做 cleaner；勿把 search／channel 併進同一 utility Worker。

---

## 7. 現實風險清單（工程＋產品）

| 風險 | 說明 |
|------|------|
| **ToS／版權** | 第三方 API ≠ 授權轉發字幕；終端用戶與平台責任需產品條款寫清 |
| **無字幕** | 404／空稿常見；必須 soft-fail → 上傳 |
| **Fragile upstream** | YT 改版可同時打掛直連與部分第三方 |
| **CF／CORS** | 前端勿直連；Worker egress＋固定 UA |
| **Abuse** | 批量抓字幕＝成本＋封鎖；rate limit、per-user quota、feature flag |
| **Resell 條款** | TranscriptAPI Terms 限制轉售；商業包裝前確認授權 |
| **期待管理** | 「社群連結 Worker」文案若含 IG／TikTok＝過度承諾 |

---

## 8. 待 Bernard 決策

1. **產品政策**：鎖 **E（hybrid）** 還是嚴格 **D（上傳 only）** 到 v1 結束？  
2. Phase 1 主路徑：**1a TranscriptAPI-style** vs **1b OAuth 自有片** vs 兩者 feature-flag？  
3. Caption flat Credits 要走 **嚴格 ×2 公式** 還是 **provisional UX 價**（再對帳調）？  
4. LLM 預設開哪些：僅清理、翻譯、摘要？（各自獨立 Quote 或 bundle）  
5. 本機是否安裝 `youtube-full` 僅供 agent 研究（與產品解耦）？

---

## 9. 參考

- youtube-full SKILL：https://github.com/ZeroPointRepo/youtube-skills/blob/main/skills/youtube-full/SKILL.md  
- youtube-skills README：https://github.com/ZeroPointRepo/youtube-skills  
- TranscriptAPI Terms：https://transcriptapi.com/terms  
- OpenAPI：https://transcriptapi.com/openapi.json  
- YouTube captions.download：https://developers.google.com/youtube/v3/docs/captions/download  
- YouTube Developer Policies：https://developers.google.com/youtube/terms/developer-policies  
- 本 repo：`worker/src/skills/handlers/media-transcribe.ts`（拒 `source_url`）  
- 前置研究：[youtube-transcript-skills.md](./youtube-transcript-skills.md)

---

*建立：2026-07-29 · research-only*
