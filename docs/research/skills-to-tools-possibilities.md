# Skills → tools possibilities（研究索引）

> **性質**：研究索引（非產品承諾）。  
> **日期**：2026-07-29  
> **產品決策／架構**：[plan/tool-skills-platform.md](../../plan/tool-skills-platform.md)（SkillRunner；三 runtime lanes；internal tools 部署；P0–P2 狀態；短 backlog）

外部 agent skill、CLI gist、第三方 API 能否變成 btai **first-party tool／AI worker**？本目錄收斂「可行性／ToS／runtime」深潛；plan 只留決策與優先序。

---

## 研究檔

| 檔案 | 來源（原 plan） | 一句結論 |
|------|-----------------|----------|
| [youtube-transcript-skills.md](./youtube-transcript-skills.md) | §10 + §12 | MVP／v1 **不做**社群連結抓取；合規後 P3+ 可評估 OAuth 自有片或 managed caption provider；**不**整包 adopt `youtube-full` SKILL.md |
| [social-link-transcript-worker.md](./social-link-transcript-worker.md) | 延伸（連結→稿 Worker） | `youtube-full`＝TranscriptAPI（僅 YT）；CF 用 Worker `fetch`＋cleaner；FB／IG／TT／X **不** scrape；政策＝上傳 → YT-only hybrid |
| [defuddle-tools-worker.md](./defuddle-tools-worker.md) | §11 | Defuddle → `skill.web.article_to_md` 技術可行（Workers + linkedom）；**P3**；勿與 AI researcher 混角色 |
| [proposed-workers-research-yt-img2threejs.md](./proposed-workers-research-yt-img2threejs.md) | 三提案 | **A** Research＝Lane B 包裝既有 catalog；**B** YT＝Partial／P3+；**C** img2threejs＝Partial（AI／Workflow 出 TS，非 Workers drop-in） |

相關（既有）：

| 檔案 | 關係 |
|------|------|
| [local-tool-families-2026-07-29.md](./local-tool-families-2026-07-29.md) | 三族 local_tool catalog 決策 |
| Spike `.scratch/defuddle-spike/` | Defuddle + linkedom 本機驗證（未做 Wrangler） |

---

## First-party skills／tools 庫存（可行優先序）

| 候選 | skill／route | Lane | 狀態 | Credits 提示 | 閘門 |
|------|--------------|------|------|--------------|------|
| Document assemble | `skill.document.assemble` | A | catalog；runtime gap | flat 10／job | PDF 實作 |
| Image convert | `skill.image.convert` | A | stub／needs_container | flat 2／job | Container／sharp |
| Video process | `skill.video.process` | A | stub／needs_container | flat 5／job | ffmpeg Container |
| Audio convert | `skill.audio.convert` | A | stub／needs_container | flat 3／job | Container |
| Text normalize | `skill.text.normalize` | A | ✅ 可跑 | flat 1／job | — |
| Transcript cleaner | `skill.transcript.cleanup` | A | ✅ 可跑 | flat 2／job | — |
| Media STT | `skill.media.transcribe` | A | stub；拒 URL | 2／15s prov. | STT key；拒社群 |
| Web→md（Defuddle） | `skill.web.article_to_md`（擬） | A | P3 研究 | ~2–5 flat | SSRF／Wrangler |
| YT caption | `skill.link.youtube_transcript`（擬） | A | P3+ 研究 | flat caption＋2 cleaner | 法務；非「任意」 |
| Research Junior／Senior | `researcher.*`／`web_researcher.*` | B（±A fetch） | catalog draft；execute gap | token ± query | **非** local_tool |
| Domain researchers | market／tech／policy `*.mid.*` | B | catalog draft | `text.mid.*` | 角色包裝 |
| Image→Three.js | AI／Workflow（擬） | B／C | 提案研究 | 大額 token／flat hybrid | 勿假 skill；非完整 agent 迴圈上 Workers |
| FB／IG／TT scraper | — | — | **不做** | — | ToS |
| Agent SKILL.md drop-in | — | — | **不做** | — | 改編契約，不搬 prompt |
| 用戶自訂 skill 碼 | WfP／Sandbox | — | P5+ | TBD | Marketplace |

**Lane**：A＝SkillRunner · B＝ProviderRegistry · C＝Hybrid（見 plan §4.1）。

---

## 產品閘門（摘要）

| 候選 | 時程 | 閘門 |
|------|------|------|
| 上傳 SRT／影音 → cleaner／STT | **已／進行中** | 自有資產；見 plan P1–P2 |
| `web_fetch_md`（Defuddle） | **P3** | SSRF／robots／版權；Wrangler spike |
| Research Junior／Senior 包裝 | **P3** | execute＋rate cards；勿 fake local_tool |
| `youtube_transcriber` | **P3+** | 產品政策 + 法務；非 yt-dlp playlist 下載 |
| Image→Three.js | **P4+** | spike one-shot TS；完整 gate＝Workflow／Container |
| FB／IG scraper | **不做** | — |
| Agent SKILL.md drop-in | **不做** | 改編 API 契約，不搬 prompt |

---

*更新：2026-07-29 · 加提案研究＋庫存表*
