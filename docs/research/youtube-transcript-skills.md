# YouTube 逐字稿／連結轉寫與 agent skills 研究

> **性質**：研究＋產品／架構建議；**不實作** yt-dlp／爬蟲於 production、**不安裝** agent skill 進產品。  
> **日期**：2026-07-29  
> **產品決策**：[plan/tool-skills-platform.md](../../plan/tool-skills-platform.md)（P3+ 候選；MVP／v1 不做連結抓取）  
> **索引**：[skills-to-tools-possibilities.md](./skills-to-tools-possibilities.md)

**觸發**

1. 用戶分享 [gist: ahmedelfateh yt-dlp 安裝與 playlist 下載](https://gist.github.com/ahmedelfateh/1fb41012b451c7b6d83bc10ff147d336)，以為與「拿 YouTube 字幕／處理各種情況」直接相關。  
2. 用戶問能否使用「youtube full skill.md」。

**對齊**：SkillRunner（非 WfP）；既有 `skill.transcript.cleanup`／`skill.media.transcribe`（拒社群 URL）。

---

## 1. Gist 現實檢查（需糾正假設）

| 用戶假設 | 實際 gist 內容 |
|----------|----------------|
| gist ≈ YouTube **transcript** 管線 | **否**。gist 標題／正文是 **`yt-dlp` 安裝**（Linux apt+pip／Windows exe／Mac Homebrew）＋**整份 playlist 影音下載**（`-o` 模板、`-f best`、`--merge-output-format mp4`） |
| 涵蓋官方字幕／自動字幕／無字幕 fallback | **未涵蓋**。無 `--write-subs`、`--write-auto-subs`、`--skip-download`、`--list-subs`、VTT→md |
| 可直接當 btai Skill 規格 | **不可**。最多是「團隊本機可用 yt-dlp」的入門筆記（且文案標 ChatGPT Generated） |

**結論**：gist 與「可靠逐字稿」只有間接關係——`yt-dlp` **可以**當字幕抽取 CLI（見 §2），但 **該 gist 本身不是 transcript 指南**。產品決策勿建立在「照 gist 做 = 有字幕 Skill」。

---

## 2. 互補技術路徑（研究用；非 MVP 承諾）

### A) `yt-dlp` 只抓字幕（不下完整影片）

典型旗標（社群／官方 README 慣用）：

```bash
yt-dlp --skip-download \
  --write-subs --write-auto-subs \
  --sub-langs "zh.*,en.*" \
  --convert-subs srt \
  --list-subs   # 探測用；正式 job 可先 list 再 write
  "VIDEO_URL"
```

| 能力 | 說明 |
|------|------|
| 官方／手動字幕 | `--write-subs` |
| 自動字幕 | `--write-auto-subs`（多數片有；標點／專有名詞差） |
| 語系 | `--sub-langs`（可 regex，如 `zh.*`）；`youtube:skip=translated_subs` 可跳過機翻軌 |
| 格式 | 常為 VTT；`--convert-subs srt` 或下游解析 |
| 不下片 | **必須** `--skip-download`，否則變成影音下載（頻寬／儲存／ToS 更重） |
| 已知坑 | 手動 vs auto 偏好在單一指令並非永遠乾淨（yt-dlp#9371 討論）；空檔／截斷 VTT 需驗證；age-gate／會員／地區可能要 cookies（產品上極敏感） |

### B) `youtube-transcript-api`（Python）

- 走 YouTube 網頁同款 **內部 timedtext**；**無** API key；可區分 manual vs generated；可選語系／翻譯軌。
- **優點**：比拉整片輕；介面貼「list → fetch → segments」。
- **缺點**：非官方；YouTube 改格式即全線掛；**雲端 IP（含常見 VPS／CF egress）易被擋／429**；age-restricted 常需 cookies；production 文檔常暗示住宅 proxy——對 SaaS **運維與合規都差**。

### C) 官方 YouTube Data API `captions.download`

- 需 **OAuth**；文件明確：**呼叫者須對該影片有 edit 權限**（實務＝自有／CMS 內容）。
- Quota 重（download 約 200 units／次）；**不**適合「任意公開連結貼上就抓」。
- Developer Policies：**禁止 scrape** YouTube Applications／取得 scraped data；API 客戶不得鼓勵他人 scrape。
- **合規產品化**的窄門：用戶連 Google → 只轉寫**自己頻道**的字幕軌（仍須產品／法務確認條款與 UX）。

### D) 無字幕 fallback

| Fallback | 說明 | 與現有技能 |
|----------|------|------------|
| 用戶上傳 SRT／VTT／純文字 | 最合規、最穩 | 已有 `skill.transcript.cleanup` ✅ |
| 用戶上傳影音 → STT | 成本依時長；隱私清楚 | `skill.media.transcribe`（stub；拒社群 URL） |
| 平台代下載音訊再 Whisper | 技術可行；**ToS／版權風險更高**（下載影音本體） | **不建議**當官方路徑 |
| 回錯誤＋引導上傳 | 產品誠實 | MVP／v1 預設 |

---

## 3. 「處理各種情況」決策樹（技能邏輯草圖）

```
輸入: url + preferred_langs[]
  │
  ├─ URL 非 youtube.com／youtu.be → reject（FB／IG／其他：永不進此 skill）
  ├─ SSRF／非公開 host 形態 → reject
  │
  ├─ [合規模式 = user_upload_only] → 本 skill 不存在；導向上傳
  │
  ├─ [合規模式 = oauth_own_channel]
  │     └─ Data API captions.list／download
  │           ├─ 有軌 → SRT／VTT → transcript_cleaner → md
  │           └─ 無／無 edit 權 → 明確錯誤（勿靜默改走 scrape）
  │
  └─ [合規模式 = gray_caption_fetch]  ※ 僅研究；建議產品預設關閉
        ├─ list tracks（manual 優先，再 auto；跳過 live_chat／純翻譯若設定）
        ├─ 選語系：preferred → 原文 → en → 任一 available
        ├─ fetch VTT／SRT
        │     ├─ 空／過短／截斷 → retry 一次或 fail soft + warning
        │     └─ OK → transcript_cleaner → md
        ├─ age-gate／login-required／region-block → fail（不代登、不存用戶 cookies 於平台）
        ├─ rate-limit／IP block → fail + 退避（不自動上 proxy 迴避除非法務批准）
        └─ 無任何字幕 → 導向「上傳檔／上傳影音走 media_transcriber」；不自動下載影音
```

---

## 4. 建議架構（對齊 SkillRunner／Container；**非** WfP）

Worker 只分派；重／CLI 在 Container；長任務走 Queue（可選 Workflows 編排 cleaner）。

```
HTTP Execute
  → Quote／Reserve（flat 或「嘗試費」政策另定）
  → Queue message
       → SkillRunner.run("skill.link.youtube_transcript" | 候選 id)
            ├─ Workers 內：驗證 URL／lang／政策 gate（拒絕 FB／IG）
            └─ containerAdapter（Python 或 Node + yt-dlp binary）
                 → 產出 raw.srt|vtt + meta（source=manual|auto、lang、warnings）
       → SkillRunner.run("skill.transcript.cleanup")   // 已存在、可跑
       → R2 artifact（cleaned.md）+ usage
  → Capture／Release
```

| 決策 | 建議 |
|------|------|
| Runtime | **`runtime: container`**（yt-dlp 或 Python lib）；**不要**塞進純 Workers CPU — 但若用 TranscriptAPI 類 HTTP provider，則可 `worker` + fetch（見 §7） |
| WfP | **不用**（first-party skill） |
| 串接 | 輸出餵既有 **`transcript_cleaner`**；勿在抓取 skill 內重做 md 清理 |
| Catalog 命名 | 偏好 **`youtube_transcriber.*`**（範圍窄、誠實）勝過泛稱 `link_transcriber`；若用 `link_*` 必須 allowlist 僅 YT |
| Credits | 成功才 Capture flat；重複失敗／ToS 擋下 **Release**；勿依「片長」對 caption-only 計費（不可靠） |
| Observability | 記錄 `failure_class`（no_captions／blocked／age_gate／parse_error），勿記完整 cookies |

---

## 5. 是否應列 P3+ Worker？

**是：維持／明確標為 P3+（合規閘門後），MVP／v1 不進 registry 實作。**

| 候選 id | 建議 |
|---------|------|
| `youtube_transcriber.utility.*` | P3+ 候選；僅 YT；需產品政策 + 法律綠燈 |
| `link_transcriber.*` | **不建議**當第一個名字（暗示 FB／IG）；若要做，做成薄 facade + allowlist |
| FB／IG scrapers | **不做**（明確排除於 MVP 與預設 Later） |

現況已對齊：`media_transcriber` stub **拒絕**社群 URL；`transcript_cleaner` 只吃用戶上傳稿。

### 「YouTube／FB／IG → 逐字稿」誠實結論

- **不要**在 MVP／v1 把「貼社群連結自動抓字幕」做成官方 Skill。
- 合規路徑：
  1. **用戶上傳**影音／字幕檔 → `media_transcriber`／`transcript_cleaner`；
  2. 僅 **官方允許的 API**（若未來接 YouTube Data／字幕 API，且條款允許產品化）→ 獨立 route，法律審查後再開；
  3. FB／IG：**預設不做**非官方抓取。
- 產品文案可做「貼上字幕文字／上傳 SRT」而非「貼 IG／YT 連結」。

---

## 6. ToS／法律／濫用風險（誠實）

| 路徑 | 風險等級 | 說明 |
|------|----------|------|
| 用戶上傳 SRT／影音 | **低** | 用戶對內容負責；平台做清理／STT；對齊 CONTEXT「自有資產」工具敘事 |
| Data API + 用戶 OAuth（自有片） | **中低→中** | 官方通道；仍須遵守 API Services／Developer Policies、quota、不得擴大到他人內容 |
| yt-dlp／transcript-api 抓任意公開片字幕 | **高（灰區）** | 繞過官方 API；Policies 禁 scrape；帳號／IP 封鎖；版權與自動化濫用；商業 SaaS 暴露面大 |
| 代下載完整影音再轉寫 | **更高** | 頻寬／儲存／侵權協助觀感；gist 的 playlist download 更偏此類——**產品不應跟** |
| 代管用戶 cookies 過 age-gate | **極高** | 帳號安全、服務條款、兒童／敏感內容合規 |

**產品政策建議（給 Bernard 選一）**

1. **預設推薦（MVP→v1）**：**僅用戶上傳**（文字／SRT／VTT／影音）→ `transcript_cleaner`／`media_transcriber`。文案：「貼上字幕或上傳檔案」，**不要**承諾「貼 YouTube 連結」。  
2. **Later 合規窄門**：用戶 Google OAuth → 只轉寫**自己頻道**有 edit 權的字幕（Data API）。  
3. **不建議上線**：平台代抓任意 YT 連結（即使「只抓字幕」）；更不要跟 gist 做 playlist／影音下載。  
4. 若堅持 gray fetch：須 **書面法務接受**、嚴格 rate limit、abuse 偵測、無 proxy 軍備競賽預設、隨時可關 feature flag——且仍可能被 Google 切斷。

### MVP／Later：做／不做

| 階段 | 做 | 不做 |
|------|----|------|
| **MVP** | 維持上傳路徑；SkillRunner + cleaner 已就緒；media STT 有 key 再接 | YT／FB／IG 連結抓取；yt-dlp 進 production；WfP |
| **v1** | TaskStep→SkillRunner；Container 先服務雪景 mux／音訊；文案與錯誤訊息拒 URL | 社交 scraper；把 `media_transcriber` 當爬蟲包裝 |
| **P3+** | 若選政策 2：`youtube_transcriber` + OAuth + ADR；鏈 `transcript_cleaner` | FB／IG；任意 URL gray fetch（除非法務例外） |
| **永不（預設）** | — | 跟 gist 做 playlist 影音下載當「轉寫功能」；存用戶 YT cookies 過閘 |

### 待 Bernard 決策

1. 產品政策鎖定：**上傳 only** vs **OAuth 自有頻道** vs（不建議）gray fetch。  
2. 若選 OAuth：開 ADR + catalog stub（`needs_oauth`／`runtime: workflow`），**仍不**先寫 yt-dlp。  
3. 工程優先序不變：Crew／Queue → SkillRunner → Container（ffmpeg）→ STT；**連結轉寫不插隊**。

---

## 7. YouTube skill.md／`youtube-full` 研究

### 7.1 環境搜尋結果（Bernard 本機）

| 搜尋範圍 | 結果 |
|----------|------|
| `~/.claude/skills/**` | **無** YouTube／yt-dlp／transcript skill；僅 CF／Obsidian／Defuddle 等 |
| `~/.agents/skills/**` | **無** |
| `~/.cursor/skills*`、`~/.cursor/plugins/**/skills/**` | **無** YouTube SKILL.md（plugins 為 CF／Supabase／Firebase／Stripe） |
| `~/.openclaw/skills` | 僅 Defuddle／Obsidian 等 symlink；**未**安裝 `youtube-full` |
| `btai_v2/**` | **無** youtube skill.md；僅本研究與測試拒社群 URL |
| Glob `**/youtube*/**/SKILL.md`、`*youtube*SKILL*` | **0** 命中於上述 agent skill 路徑 |

**結論**：本機 **沒有**已安裝的「YouTube full」SKILL.md。用戶所指應對齊公開 agent skill 生態中的 **`youtube-full`**（見下），而非 repo 內既有檔案。

### 7.2 目標 skill：`youtube-full`（ZeroPointRepo／TranscriptAPI）

| 欄位 | 內容 |
|------|------|
| **名稱** | `youtube-full`（v1.5.0） |
| **來源** | [ZeroPointRepo/youtube-skills](https://github.com/ZeroPointRepo/youtube-skills) · path `skills/youtube-full/SKILL.md` |
| **安裝（agent）** | `npx skills add ZeroPointRepo/youtube-skills --skill youtube-full` 或 `npx clawhub@latest install youtube-full` |
| **授權敘述** | repo README：MIT © TranscriptAPI |
| **本質** | **Agent Skills 說明書**：教 Claude／Cursor／OpenClaw 用 `curl` 打 [TranscriptAPI.com](https://transcriptapi.com) REST；**不是**可部署的 Workers 模組、**不含** yt-dlp binary |

#### 實際能力（做／不做）

| 能力 | 有？ | 說明 |
|------|------|------|
| 逐字稿／captions | ✅ | `GET /api/v2/youtube/transcript`（segments + 可選 timestamp／metadata） |
| 影片／頻道搜尋 | ✅ | `/youtube/search` |
| 頻道 resolve／最新／分頁列表／頻道內搜尋 | ✅ | resolve／latest **標為 free**；videos／search 計 credit |
| Playlist 列表 | ✅ | `/youtube/playlist/videos` |
| 下載影音本體 | ❌ | skill 明確「Not for uploads…」；README 強調 **No yt-dlp** |
| 留言／comments | ❌ | 未提供 |
| 本地 Whisper／STT | ❌ | 依賴上游字幕／其後端 |

#### Runtime 分類

| 層 | 判定 |
|----|------|
| Claude／Cursor **agent skill** | ✅ 這是它的原生形態（prompt + curl recipe + `TRANSCRIPT_API_KEY`） |
| Cloudflare **Worker／Container 可直接「跑 SKILL.md」** | ❌ SKILL.md 不是可執行碼 |
| Worker 呼叫 **同一 REST API**（`fetch` + Bearer） | ✅ **技術可行**、輕量、無需 Container／binary（對比 §2A 的 yt-dlp） |
| Workers for Platforms | ❌ 不需要；仍應 first-party registry skill |

同 repo 還有窄版別名（`transcript`、`captions`、`subtitles`、`youtube-search`、`youtube-channels`、`youtube-playlist`、`yt` 等）— 對 btai 來說 **只評估 API 能力**，不必安裝整包 agent skill。

### 7.3 其他相關 skill（未安裝；對照）

| Skill | 機制 | vs CF packaging |
|-------|------|-----------------|
| **youtube-full**（本節主體） | TranscriptAPI HTTP | **最易** Workers-native |
| feiskyer／`youtube-transcribe-skill` | 本機 `yt-dlp` + 瀏覽器 fallback | 需 Container／本機；與 §2A 同族 |
| `ingest-youtube`（vault） | yt-dlp → md vault | 本機／vault 工作流，非 SaaS worker |
| yaniv-golan／`ytd-skill` | yt-dlp + ffmpeg **下載影音** | **拒絕**進產品（對齊 §6／gist 風險） |
| digaide_v3 附件管線（非 skill.md） | Worker Innertube 直連 + Gemini `file_uri` fallback | 已有 CF 實務經驗；**仍非**官方 YouTube API；ToS 灰區同 §6 |

### 7.4 能否變成 first-party `local_tool`／`skill_id`？

**可以「改編 API 契約」，不要「整包採用 SKILL.md」。**

| | Agent `youtube-full` | btai SkillRunner 目標態 |
|--|----------------------|-------------------------|
| 觸發 | LLM 讀 SKILL 後自由 curl | `run(skill_id, input, config)` 嚴格驗證 |
| I/O | 非結構化聊天 | 固定 JSON in／artifact out |
| 金鑰 | 用戶本機 `TRANSCRIPT_API_KEY` | 平台 secret（或 Later：用戶自帶 key） |
| Credits | TranscriptAPI credit | btai flat Credits + 上游成本 |
| 範圍 | transcript+search+channel+playlist「全家桶」 | MVP 候選應 **只鎖 transcript**（見下） |

**建議 skill 切分（若開閘）**

| skill_id（sketch） | 輸入 | 輸出 | Runtime |
|--------------------|------|------|---------|
| `skill.link.youtube_transcript` | `{ url \| video_id, lang? }` | raw text／segments → 再餵 `skill.transcript.cleanup` | `worker` + **provider** `transcriptapi`（或 Gemini／OAuth，政策決定） |
| （Later）`skill.youtube.search` 等 | query／channel／playlist | JSON list | 更像 **AI research worker 工具**，不宜塞進「工具員工」敘事 |

**I/O sketch（僅 transcript）**

```json
{
  "input": { "url": "https://www.youtube.com/watch?v=…", "preferred_langs": ["zh-Hant", "en"] },
  "config": { "provider": "transcriptapi", "include_timestamps": true },
  "output": {
    "segments": [{ "text": "…", "start": 0, "duration": 2.1 }],
    "language": "en",
    "source": "provider_caption",
    "warnings": []
  }
}
```

成功後 **必須**串既有 `transcript_cleaner` → md；勿在 provider adapter 內重做清理。

### 7.5 與 yt-dlp／合規路徑重疊

| 主題 | yt-dlp／官方路徑（§2–§6） | `youtube-full`／TranscriptAPI | 關係 |
|------|--------------------------|-------------------------------|------|
| yt-dlp gist／playlist 下載 | 糾正「gist≠字幕」；產品不跟下載 | **不**下載影音；對齊「字幕 only」較好的一面 | **互補**（另一條字幕供應鏈） |
| `youtube-transcript-api`／雲端 IP 擋 | 直連易 429 | 賣點＝代管繞過雲端 IP | **技術替代**灰區直連 |
| Container + yt-dlp | 建議 runtime | **可不需** Container（Worker `fetch` 即可） | **簡化 runtime**；合規問題不消失 |
| 官方 Data API OAuth 自有片 | 合規窄門 | **不取代**；仍是最乾淨產品敘事 | **並存政策選項** |
| `transcript_cleaner`／`media_transcriber` | 上傳路徑已就緒 | 連結抓取成功後應 **餵 cleaner**；無字幕仍導上傳／STT | **串接，非衝突** |
| Search／channel／playlist | 範圍外 | youtube-full 全家桶 | **超出** tools-worker 邊界； defer 給 researcher／Crew |
| ToS／反 scrape | 高風險灰區；禁 scrape 政策 | TranscriptAPI 自承獨立服務、資料源自 YT；**客戶仍須遵守 YT ToS／版權**；產品責任未轉嫁乾淨 | **風險同族**，勿因「有 API 包裝」視為合規綠燈 |

### 7.6 建議：adapt／defer（**不** adopt 整包）

| 選項 | 判定 | 理由 |
|------|------|------|
| **Adopt** 整份 `youtube-full` SKILL.md 當產品 worker | ❌ **Reject** | Agent prompt≠SkillRunner；全家桶過寬；金鑰／計費／錯誤模型不合 catalog |
| **Adapt** TranscriptAPI（或同等）為 `youtube_transcriber` 的 **provider adapter** | ⚠️ **Defer → P3+** | Workers 技術上漂亮；仍須產品政策＋法務（同 §6） |
| **Install** 到 `~/.claude/skills` 供 Bernard **本機 agent** 用 | 可選、**與 btai 產品解耦** | 個人研究加速可以；**不要**等同上線 |
| 跟 yt-dlp 下載類 skill（ytd-skill 等） | ❌ **Reject** | 對齊「永不預設」 |

| 階段 | 做 | 不做 |
|------|----|------|
| **MVP／v1** | 維持上傳 → cleaner／media_transcriber | 不安裝 youtube-full 進產品；不接 TranscriptAPI |
| **P3+**（政策閘門後） | 若選「連結字幕」：優先評估 **managed provider（如 TranscriptAPI）** 作 Worker adapter，或 OAuth 自有片；輸出 → cleaner | 把 search／channel／playlist 塞進同一個 utility worker |
| **永不（預設）** | — | 把 agent SKILL.md drop-in 當 runtime；代下載影音；以「第三方有 Terms」當作 Google 允許 scrape |

**一句推薦**：`youtube-full` **證明**「純 HTTP 字幕 API 比 yt-dlp Container 更適合 CF」；**不能**跳過合規決策。產品路徑＝**改編 provider**，不是 **搬 SKILL.md**。

### 7.7 待 Bernard 決策（youtube-full 相關）

1. 本機是否安裝 `youtube-full` 僅供 agent 研究（與產品無關）？  
2. P3+ 若做連結字幕：provider 優先序 — **TranscriptAPI** vs **Gemini file_uri**（digaide 經驗）vs **OAuth Data API** vs（不建議）自建 yt-dlp？  
3. Catalog 是否永遠只做 `youtube_transcriber`（單片字幕），把 search／channel 留給 AI research Crew？

---

## 8. 延伸：社群連結 → transcript Worker（2026-07-29）

完整方案比較（YouTube vs FB／IG／TikTok／X）、Python 可行性、CF SkillRunner／Credits、分階段政策 → **[social-link-transcript-worker.md](./social-link-transcript-worker.md)**。

**摘要對齊本檔**：`youtube-full` = TranscriptAPI REST（僅 YT）；Phase 0 上傳；Phase 1 YouTube-only（managed caption API 或 OAuth）；其他社群預設不 scrape。

---

## 9. 參考

- Gist（安裝＋playlist 下載，**非** transcript）：https://gist.github.com/ahmedelfateh/1fb41012b451c7b6d83bc10ff147d336  
- yt-dlp 專案：https://github.com/yt-dlp/yt-dlp  
- youtube-transcript-api：https://github.com/jdepoix/youtube-transcript-api  
- YouTube Data API Captions: download：https://developers.google.com/youtube/v3/docs/captions/download  
- YouTube API Services Developer Policies（含反 scrape）：https://developers.google.com/youtube/terms/developer-policies  
- youtube-full SKILL.md：https://github.com/ZeroPointRepo/youtube-skills/blob/main/skills/youtube-full/SKILL.md  
- youtube-skills README：https://github.com/ZeroPointRepo/youtube-skills  
- TranscriptAPI：https://transcriptapi.com/ · [Terms](https://transcriptapi.com/terms)  
- Agent Skills 格式：https://skills.sh  
- digaide_v3 `youtubeExtract.ts`／Gemini fallback（他專案經驗，非 btai 承諾）  
- 社群連結 Worker 深潛：[social-link-transcript-worker.md](./social-link-transcript-worker.md)

---

*更新：2026-07-29 · 自 `plan/tool-skills-platform.md` §10／§12 抽出；§8 指向 social-link 研究*
