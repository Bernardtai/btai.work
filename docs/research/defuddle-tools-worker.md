# Defuddle 作為 tools worker 研究

> **性質**：研究＋計畫；**無** catalog／SkillRunner 產品接線。  
> **日期**：2026-07-29  
> **Spike**：`.scratch/defuddle-spike/`（Node + `linkedom` 本地可跑；未做 Wrangler 打包驗證）。  
> **產品決策**：[plan/tool-skills-platform.md](../../plan/tool-skills-platform.md)（P3 `tool.web_fetch_md`）  
> **索引**：[skills-to-tools-possibilities.md](./skills-to-tools-possibilities.md)

**對齊**：Skill Registry（非 WfP）；first-party skill；與 AI `web_researcher` 分工。

---

## 1. Defuddle 是什麼

| 面向 | 事實 |
|------|------|
| **產品** | [defuddle.md](https://defuddle.md/)／[kepano/defuddle](https://github.com/kepano/defuddle) — 網頁主內容提取（Mozilla Readability 替代），輸出乾淨 HTML 或 Markdown |
| **用途起源** | Obsidian Web Clipper；設計目標「any environment」但**需要 DOM `Document`** |
| **授權** | **MIT**（`defuddle@0.19.2`） |
| **形態** | (1) Browser：`new Defuddle(document)`；(2) Node：`defuddle/node` + 外部 DOM；(3) CLI：`defuddle parse <url\|file\|stdin> --md` |
| **依賴** | 核心無必填 runtime dep；**optional**：`linkedom`、`turndown`（md）、`mathml-to-latex`／`temml`（full math）。CLI 另用 `commander` |
| **DOM** | **是** — 非純字串正則。Node 路徑接受 linkedom／JSDOM／happy-dom 的 `Document`；`linkedom-compat` 還會 polyfill `styleSheets`／`getComputedStyle` |
| **非 AI** | 確定性抽取／清理；**不是**搜尋綜述、不是 LLM research |

與 Mozilla Readability 差異（上游 README）：較寬鬆移除、腳註／數學／程式碼輸出較一致、可用 mobile styles 猜雜訊、多抓 metadata／schema.org。

---

## 2. Cloudflare 可行性矩陣

| 路徑 | 判定 | 說明 |
|------|------|------|
| **Workers（V8）+ `defuddle/node` + `linkedom`（建議 `linkedom/worker`）** | **Partial → 可行（首選）** | Workers **無原生 DOM**；linkedom 專為 DOM-less／Workers 設計。Spike 已證 Node 抽取；**Wrangler bundle／CPU／大 HTML 記憶體尚未驗證**。需 `nodejs_compat` 視 turndown／套件而定 |
| **Workers + JSDOM** | **不建議** | 重、偏 Node／browser 模擬；Workers 上易炸包體與 API 缺口 |
| **Workers `HTMLRewriter` 直接「跑 Defuddle」** | **否** | HTMLRewriter = 串流改寫，**不是**可查詢／評分的完整 DOM；無法 drop-in。若自寫輕量提取器可參考其選擇器思路，但那是**另一套 skill**，不是 Defuddle |
| **Containers／Sandbox + CLI 或 Node** | **Yes（備援／過重）** | 完整 Node，可跑 `npx defuddle`；冷啟動與成本對「HTML→md」過重，僅在 Workers 打包失敗或需重 CLI 時再用 |
| **Browser Rendering（Puppeteer／`/markdown`）** | **互補／競品** | 適合 SPA／JS 渲染後再丟給 Defuddle；CF 亦有 `/markdown` Quick Action。成本與 ToS／open-proxy 風險更高；**勿**當 MVP 預設路徑 |
| **Workers for Platforms** | **不需要** | first-party skill 用 registry，非動態 User Worker |

**結論（一句）**：可當 **local_tool skill**；**優先 Workers + linkedom**；Container 備援；**不要**用 HTMLRewriter 假裝 Defuddle。

---

## 3. 產品適配（vs AI web workers）

| | Defuddle skill（local_tool） | `web_searcher`／`web_researcher`（AI） |
|--|------------------------------|----------------------------------------|
| 本質 | 確定性 HTML→md | LLM + search binding、綜述／答案 |
| 輸入 | URL **或** 用戶提供的 HTML | query／任務描述 |
| 輸出 | `article_md` + metadata（title、author…） | `report_md`／結構化答案 |
| Credits | flat ~2–5 cr／job（可預測） | token + `web_search.per_query` |
| Catalog 角色 | 如「頁面清理員」／utility | 已有 Mr Crawl 等 research 角色 |

**不要**把 Defuddle 塞進 researcher 的 prompt 管線當隱形步驟而不曝光為 tool——若 Crew 需要「先清頁再寫」，應是 **兩個 step**：`tool.web_fetch_md` → AI worker。

---

## 4. 建議包裝（對齊 SkillRunner）

| 欄位 | 建議值 |
|------|--------|
| Catalog worker id | `web_page_cleaner.utility.local`（或 `web_fetch_to_md.utility.local`） |
| Route | `tool.web_fetch_md` · `kind: local_tool` |
| Skill id | `skill.web.article_to_md` |
| Runtime | `worker`（首選）；fallback `container` 僅若 bundle 失敗 |
| Credits hint | ~2–5 cr／job；失敗（fetch 拒、空內容）**不 Capture** |

**I/O 契約（sketch）**

```json
{
  "input": {
    "url": "https://example.com/post",
    "html": null,
    "max_html_bytes": 2000000
  },
  "config": {
    "markdown": true,
    "frontmatter": false,
    "use_async_extractors": false,
    "user_agent_profile": "default"
  },
  "output": {
    "markdown": "…",
    "title": "…",
    "author": "…",
    "word_count": 420,
    "source_url": "https://…"
  }
}
```

**架構 sketch**

```
TaskStep
  → SkillRunner.run("skill.web.article_to_md")
       ├─ validate URL（https only；拒 private IP／metadata／SSRF）
       ├─ fetch HTML（Worker fetch；size／timeout cap）  // 或跳過若 input.html
       ├─ linkedom parseHTML (+ styleSheets／getComputedStyle polyfill)
       ├─ Defuddle(document, url, { markdown: true, useAsync: false })
       └─ R2 artifact + flat usage
```

建議 **預設 `useAsync: false`**（關閉 Defuddle 對第三方 API 的 fallback，例如 FxTwitter），避免不可控 egress 與隱私外洩；站點專用 extractor 若需再開再審。

---

## 5. 失敗模式與法律／政策

| 失敗／風險 | 產品處理 |
|------------|----------|
| Paywall／登入牆 | 回 `content_blocked`／空內容警告；不重試繞過 |
| SPA 殼頁（幾乎無 SSR） | 明確 `insufficient_content`；**Later** 可選 Browser Rendering（加價＋政策） |
| Bot／403／CAPTCHA | 有限 UA 設定；**不做**指紋繞過／residential proxy |
| 超大 HTML | `max_html_bytes` 硬上限 |
| SSRF | 禁 localhost、RFC1918、link-local、metadata IP；僅 http(s) |
| robots.txt／站點 ToS | 產品文案：用戶對目標 URL 負責；可選遵守 robots（預設策略待決策） |
| 版權 | 抽取供用戶創作管線；不提供「整站鏡像」；保留來源 URL metadata |
| 與社交抓取 | **不**用 Defuddle 包裝 YT／IG／FB 影音抓取；站點 extractor（youtube／twitter 等）若觸發 ToS 灰區 → 預設關閉或 allowlist |

---

## 6. 建議時程

| 階段 | 做什麼 |
|------|--------|
| **MVP／v1** | **不做** product skill；專心 TaskStep→SkillRunner、Container(ffmpeg)、PDF |
| **P3** | Wrangler spike（bundle size／CPU）→ registry handler → catalog draft；SSRF／size 測試 |
| **P3+** | 可選 Browser Rendering fallback；Crew 範本「清頁→研究」兩步 |
| **永不（預設）** | 開放任意 URL 無 SSRF 閘；用 Defuddle 當社交下載器；WfP 動態載入 |

---

## 7. 待決策（open）

1. Catalog 命名：`web_page_cleaner` vs `web_fetch_to_md`（對外角色名 vs 技術名）。  
2. 是否預設遵守 robots.txt。  
3. SPA：永遠失敗提示 vs 加價 Browser Rendering。  
4. 是否允許 `input.html`（用戶貼上）以避開平台代抓爭議——技術上更安全，產品上可能不夠「貼連結即用」。  
5. Wrangler 實測後若 linkedom+turndown 超限 → 改 Container 或拆「只回 HTML、md 另做」。

---

## 8. 參考

- Defuddle：https://defuddle.md/ · https://github.com/kepano/defuddle · npm `defuddle@0.19.2`  
- linkedom（含 `linkedom/worker`）：https://github.com/WebReflection/linkedom  
- CF：[Node.js compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) · [HTMLRewriter](https://developers.cloudflare.com/workers/runtime-apis/html-rewriter/) · [Containers](https://developers.cloudflare.com/containers/) · [Browser Rendering markdown](https://developers.cloudflare.com/browser-run/)  
- 內部 spike：`.scratch/defuddle-spike/`  
- YouTube／連結字幕研究（勿混用）：[youtube-transcript-skills.md](./youtube-transcript-skills.md)

---

*更新：2026-07-29 · 自 `plan/tool-skills-platform.md` §11 抽出*
