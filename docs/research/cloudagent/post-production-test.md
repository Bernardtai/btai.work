# Post-production test — Crew 成敗驗收（非僅 200）

> **目標：** 驗證 production `https://btai.work` / `https://api.btai.work` 上  
> （A）建 Crew 走 Cloudflare-first Planner（偏好 `glm-4.7-flash`），以及  
> （B）官方 Crew **真的執行到終態**（`succeeded` + 可下載產物）——**不是**頁面／health 回 200 就算過。  
> **前提：** 有效 `PROD_TEST_COOKIE`（`btai_session`）。D1 migration `0019` 與 `ai` binding 已在 production。  
> **⚠️ 真實消耗 Credits／AI。** 不寫進 `release.sh` 自動跑；**deploy 後另外跑**。

相關： [implementation-status.md](./implementation-status.md) · 範例提示：[official-crew-example-prompts.md](./official-crew-example-prompts.md) · 腳本：`scripts/post-production-test.mts` · Crew 執行：`scripts/production-crew-smoke.mts`

---

## 2026-08-15 實跑（本回合）

| Stage | 結果 | 細節 |
|-------|------|------|
| 本機 platform-proxy Planner | **PASS** | `attempt_no=1` `workers-ai` `@cf/zai-org/glm-4.7-flash` success；draft `writer.mid.glm-4.7-flash` |
| A · production Grill → build-crew | **FAIL** | HTTP 201，但文字步 = `writer.mid.deepseek-v4-flash`（`has_glm_text=false`）。生產 published allowlist 尚無 glm |
| B · `official.qa-polished-brief-pack` | **FAIL** | Quote 400 `WORKER_REF_UNKNOWN` `writer.mid.glm-4.7-flash` |
| `--d1` | 未跑 | 本回合未加 flag |
| `--full`（含影片） | 未跑 | Quote 已擋；避免空燒影像 Credits |

**解法：** Admin republish `2026-08-14-workers-ai-glm-v1`（workers + crews 同一版）→ deploy Worker（`WORKERS_AI_INFERENCE=enforce`）→ 再跑本腳本。範例提示已進網站 Home 與 smoke `ALL_CREWS`。

---

---

## 最短路徑（可重複）

```bash
# 從瀏覽器登入 btai.work → DevTools → Cookies → 複製 btai_session
PROD_TEST_COOKIE='btai_session=...' npx tsx scripts/post-production-test.mts

# 可選：一併查 production D1 planner_attempts（CF-first primary）
PROD_TEST_COOKIE='...' npx tsx scripts/post-production-test.mts --d1

# 可選：跑完整三 Crew（含影片，更貴更慢）
PROD_TEST_COOKIE='...' npx tsx scripts/post-production-test.mts --full
```

也可只跑執行段（略過 Grill／建 Crew）：

```bash
PROD_TEST_COOKIE='btai_session=...' npx tsx scripts/production-crew-smoke.mts \
  --crews official.structured-pdf-studio --timeout-sec 300
# DOCX gates: styles.xml + 18–28萬/8週/松山；禁止 50萬下載/美股/咖啡詩
```

Dev（bernardtai@gmail.com test-session）：

```bash
npx tsx scripts/dev-document-assemble-e2e.mts
```

報告：`.scratch/production-smoke/post-prod-*.json` 與 `report-*.json`（gitignored）。

---

## Exit code

| Code | 意義 |
|------|------|
| **0** | PASS：Stage A（建 Crew）+ Stage B（執行）皆過；若加 `--d1` 則 D1 也過 |
| **1** | FAIL：Planner／建 Crew／Crew 執行／D1 任一失敗——看 stdout 的 `class=`／`steps:` 與 JSON report |
| **2** | 未認證（cookie 無效）——**不會**觸發真實消耗 |

---

## Stage A — 建 Crew（Planner CF-first）

腳本自動：`POST /chats` → Grill 選項迴圈 → `POST .../actions/build-crew`。

| 條件 | PASS | FAIL |
|------|------|------|
| build-crew HTTP | **201** 且有 `crew.steps` | 4xx／5xx／空 steps（印 `error.code`／`message`） |
| 文字步驟 | 至少一步為 `*.glm-4.7-flash`（opaque `worker_ref`） | 無 glm 文字步 |
| 禁止預設 | **不含** `writer.mid.gemini-3.5-flash-lite` | 仍以 gemini 當預設作者 |

失敗時印：`last planner kind`、build HTTP、steps、`has_glm_text`／`has_gemini_writer`。

### 可選 D1（`--d1`）

```bash
# 腳本會跑等價查詢；手動亦可：
npx wrangler d1 execute btai-work-v2 --remote --env production --command \
  "SELECT attempt_no, provider, logical_model_id, provider_model_id, outcome, operation, latency_ms, created_at
   FROM planner_attempts ORDER BY created_at DESC LIMIT 5;"
```

**CF-first PASS：** 近期列有 `attempt_no=1` + `provider=workers-ai` + `provider_model_id` 含 `@cf/zai-org/glm-4.7-flash` + `outcome=success`。  
僅 `attempt_no=2` Runware success → 可用性 OK、**CF-first FAIL**。

---

## Stage B — 跑 Crew（執行成敗）

呼叫 `production-crew-smoke.mts`（預設 `official.qa-polished-brief-pack`）。

**PASS 硬條件（同時成立）：**

1. `task.status === 'succeeded'`（**不是** GET `/tasks/:id` 回 200）
2. `output_artifact_ids.length >= 1`
3. 第一個 artifact download HTTP 200 且 ≥ 512 bytes

其餘一律 FAIL。失敗時 stdout + report 含：

- `crew`／`quote_id`／`task_id`
- 終態：`succeeded`｜`failed`｜`cancelled`｜`poll_timeout`｜`quote_failed_N`｜`task_failed_N`｜`poll_http_N`
- `error_code`／`error`
- `steps[]`：`order`、`status`、`worker_id`、`progress_phase`、`failure_json`
- `failure_class`：`quote`｜`task`｜`execute`｜`download`｜`timeout`｜`poll_http`｜`error`

Poll：GET 非 200 會記錄並在連續失敗後標 `poll_http_N`，**不會**默默當「還在跑」最後誤報 timeout。

---

## 與「只驗 200」的差別

| 舊做法（錯誤） | 本測 |
|----------------|------|
| 開 `btai.work`／`/v1/health` 200 → PASS | 必須 Crew **終態 succeeded** |
| 人工 Grill 走完就算過 | Stage A 斷言 glm；Stage B 真跑 task |
| execute「不在範圍」 | **execute 是硬條件** |
| `release.sh` 的 health curl | 那是 deploy 冒煙；**本測另外跑** |

---

## Out of scope（仍不評）

- `WORKERS_AI_INFERENCE=enforce`（執行路徑 flag；本測驗證 **Crew 終態**，CF-first 綁在 Planner／catalog `worker_id`）
- Catalog republish、OCR／toMarkdown、影片換模
- 需上傳資產的 Crew（如 `document-intelligence`）
- 會 honesty-gate 自攔的 Crew（如 `research-brief` 誤報 live search）

---

## 預部署（非本測）

本機 platform-proxy smoke：

```bash
env -u CLOUDFLARE_API_TOKEN npx tsx scripts/planner-cf-platform-proxy-probe.mts
```

通過 ≠ production 已 deploy；production 以本檔腳本為準。
