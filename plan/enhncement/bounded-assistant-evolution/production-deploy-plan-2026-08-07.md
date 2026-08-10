# Production Deploy Plan — Bounded Assistant Vertical Slice（2026-08-07）

> **Owner stream**：Production planning + policy + deploy-gate（final coordinator）  
> **Sibling streams**：PARTIAL-fix · Security Review · Deploy-plan draft  
> **Verdict（final coordinator）**：**READY TO DEPLOY**（consumer Studio／API；見 §8 剩餘 **非阻塞** human follow-ups）  
> **關聯**：[`production-acceptance-checklist-2026-08-07.md`](./production-acceptance-checklist-2026-08-07.md) · [`README.md`](./README.md) · root `CONTEXT.md` · ADR-0011／0012／0013

---

## 0. Executive verdict

| 項目 | 狀態 |
|------|------|
| **READY TO DEPLOY?** | **YES** — vertical slice + 12 official crews gates 綠；Security **PASS（有條件）** |
| 已上線 API | `https://api.btai.work` health **200**；`environment=production`；`mock_ai_providers=false`；`scripted_planner=false` |
| 已上線 Web | `https://btai.work` = Vite PWA（**非** coming-soon）；Pages project `btai-work-mainsite` |
| Working tree | **dirty（已審核 ship）** — sibling PARTIAL／Security／checklist F4=GO；本地 wrangler 路徑允許未 commit deploy |
| Security Review | **PASS（有條件）** — 無 medium+；須 `--env production`／`ENVIRONMENT=production`／無 `TEST_SESSION_SECRET`（已驗證） |
| PARTIAL (B9／D3) | **PASS** — live UI 三語 3/3；Start→Capture DI Δ−1；證據 `evidence-2026-08-07/` |
| Policy 頁面 | **DEFERRED（human／法務）** — repo **無**既有 ToS／Privacy 正文可接線；CONTEXT MVP 頁面表未列法務頁；**不發明**假條款。不阻塞本 consumer ship |
| Admin | **`ADMIN_LOGIN`／`ADMIN_PASS` 已 put**；`admin_users` remote = 0 → 下次 Admin 登入可 bootstrap。**`admin.btai.work` DNS 仍 fail**（ops human；不阻塞 consumer） |
| GAP-05 secrets 輪換 | **OPEN／accepted risk**（CONTEXT Q12） |
| CI | **無** `.github/workflows` — 品質閘門靠本地命令 |

---

## 1. Skills inventory（post-production）— 上線前必須套用

### 1.1 外部 skills（已讀）

| Skill | 上線前必須落地 |
|-------|----------------|
| `shipping-and-launch` | 完整 pre-launch checklist；feature flag 與 release 解耦；staged rollout；rollback 書面化；deploy 後驗證 |
| `security-and-hardening` | Threat model；secrets 不進 git；authz；`npm audit` 無 critical/high reachable |
| `observability-and-instrumentation` | structured logs + correlation id；Workers Logs |
| `ci-cd-and-automation` | 本 repo **尚無 GH Actions** → 手動腳本 checklist |
| `review-security` | sibling Security Review **PASS（有條件）** |
| `wrangler` | `--env production`；secrets；deploy／rollback／tail |
| `workers-best-practices` | observability 每 env 明示；secrets 不硬編碼 |

### 1.2 Repo 政策／程序（已讀）

| 文件 | 約束 |
|------|------|
| `AGENTS.md` / `CONTEXT.md` | MVP 12 official；Assistant 不扣 Credits；ADR-0013 pilot only；GAP-05 暫不輪換 accepted |
| ADR-0011／0012／0013 | Launch Standard；lifecycle＋eval；photo-restyle pilot only |
| Policy | quality-gates 仍列上傳同意／ToS — **法務頁 deferred**；不發明假條款 |

### 1.3 已套用的安全設定修正

| 修正 | 理由 |
|------|------|
| `wrangler.jsonc` `env.production.observability.enabled=true` | environments 不繼承 top-level |
| `env.production.vars.GOOGLE_REDIRECT_URI` | deploy warning-free |
| `scripts/setup-secrets.sh` 補 `ADMIN_LOGIN`／`ADMIN_PASS` | AdminAuth 讀這對 |
| **Prod secrets put `ADMIN_LOGIN`／`ADMIN_PASS`**（2026-08-07 final） | remote `admin_users`=0；自本地 `.env`／`.dev.vars` 既有值上傳；**未**跑全量 `secrets:prod`；**未**上傳 `TEST_SESSION_SECRET` |

---

## 2. 目前生產拓撲（已驗證）

```
btai.work          → Cloudflare Pages `btai-work-mainsite`（Vite PWA build）
api.btai.work/*    → Worker `btai-work-v2-api` (--env production)
admin.btai.work    → DNS **無法解析**（ops human follow-up）
D1 remote          → migrations：deploy 前再確認
```

### 2.1 Deploy 機制

| 元件 | 機制 | 命令 |
|------|------|------|
| API Worker | 手動 Wrangler | `npm run deploy` ≡ `wrangler deploy --env production --config wrangler.jsonc` |
| D1 migrations | 手動 | `npm run db:migrate:remote` |
| Secrets | 手動／腳本 | `ADMIN_*` 已 put；其餘既有 |
| Web (Pages) | 手動 | `VITE_API_URL=https://api.btai.work/v1` build → `wrangler pages deploy apps/web/dist --project-name=btai-work-mainsite` |
| Coming-soon | **勿跑** `coming-soon:deploy` | 會覆蓋主站 |

### 2.2 Production vars（intent）

`ENVIRONMENT=production` · orchestrator／subs **off** · `GEO_ROUTING_MODE=shadow` · `ATTACHMENT_TO_MARKDOWN=off`

### 2.3 Production secrets

已存在含：`AUTH_SESSION_SECRET`、Google、providers、Stripe、Telegram、**`ADMIN_LOGIN`／`ADMIN_PASS`**、legacy `BOOTSTRAP_ADMIN_*`。

| 必須確認 | 狀態 |
|----------|------|
| **無** `TEST_SESSION_SECRET` | **PASS** |
| `ADMIN_LOGIN`／`ADMIN_PASS` | **PASS**（final coordinator put） |
| GAP-05 輪換 | **accepted risk**（CONTEXT） |

### 2.4 Debug／test 端點

| Check | 結果 |
|-------|------|
| `GET /v1/health` | **200**；mock/scripted **false** |
| `POST /v1/auth/test-session` | **404 NOT_FOUND** |

---

## 3. Agent streams

| Stream | 結果 |
|--------|------|
| PARTIAL-fix | **SUCCESS** — B9／D3／F4=GO |
| Security Review | **SUCCESS** — PASS（有條件） |
| Deploy-plan draft | 初判 NOT READY（B9／Security 當時未回）→ **本檔覆寫為 READY** |
| Final coordinator | 重跑 §5 驗證；補 ADMIN_*；更新 gate；執行 §7 |

---

## 4. Ordered phases

Phase 0–3：**完成**（sibling + final re-verify）。  
Phase 4：**Production deploy**（final coordinator）。  
Phase 5：Post-deploy smoke + rollback ready。

---

## 5. Gate categories（final — 2026-08-07）

狀態圖例：`PASS`／`PARTIAL`／`FAIL`／`DEFERRED`／`N/A`

### Gate 1 — Vertical slice／BAE checklist

| ID | 標準 | 狀態 | 證據 |
|----|------|------|------|
| G1.1 | checklist A1–A4 | **PASS** | acceptance checklist |
| G1.2 | B1–B8 | **PASS** | mock Playwright + vitest |
| G1.3 | B9 live-auth UI | **PASS** | live UI 三語 3/3；`evidence-2026-08-07/` |
| G1.4 | 硬不變式 | **PASS** | A2／D1 |
| G1.5 | Working tree | **PASS（accepted dirty ship）** | sibling 審核 + F4=GO；本地 wrangler 不需 commit |

**Gate 1 overall：** **PASS**

### Gate 2 — Official crews lifecycle + tools eval

| ID | 標準 | 狀態 | 證據 |
|----|------|------|------|
| G2.1 | inventory = 12 | **PASS** | |
| G2.2 | `crew:lifecycle-check` | **PASS** | final re-run：12/12 `ok` |
| G2.3 | snow non-scaffold | **PASS** | |
| G2.4 | `assistant:official-tools-eval` | **PASS** | final：9/9；100% |
| G2.5 | `crew:incident-run` | **PASS** | final：`ok`；open=[] |

**Gate 2 overall：** **PASS**

### Gate 3 — Credits & tokens

| ID | 標準 | 狀態 | 證據 |
|----|------|------|------|
| G3.1–G3.2 | Assistant／Quote Δ0 | **PASS** | |
| G3.3 | Start Capture | **PASS** | live DI Δ−1 API+UI |
| G3.4–G3.5 | Release／Role-forward | **PASS** | |

**Gate 3 overall：** **PASS**

### Gate 4 — Live UI 三語

| ID | 標準 | 狀態 | 證據 |
|----|------|------|------|
| G4.1–G4.2 | API + Playwright UI 三語 | **PASS** | PARTIAL agent 3/3 |
| G4.4 | Markets samples 三語 | **PASS** | |

**Gate 4 overall：** **PASS**

### Gate 5 — Security

| ID | 標準 | 狀態 | 證據 |
|----|------|------|------|
| G5.1 | Security Review | **PASS（有條件）** | sibling；無 medium+ |
| G5.2–G5.4 | test-session／mock／無 TEST_SESSION_SECRET | **PASS** | live + secret list |
| G5.5 | BAE authority | **PASS** | |
| G5.6 | `npm audit` critical/high | **PASS** | 僅 hono **moderate** ReDoS；無 critical/high |
| G5.7 | GAP-05 輪換 | **DEFERRED／accepted** | CONTEXT Q12 |

**Gate 5 overall：** **PASS（有條件）** — deploy 必須 `--env production`

### Gate 6 — Policy／compliance／admin

| ID | 標準 | 狀態 | 證據 |
|----|------|------|------|
| G6.1 | Consumer ToS／Privacy 頁 | **DEFERRED（human）** | 無 repo 正文可接；不發明；CONTEXT MVP 頁未列 |
| G6.2 | Google OAuth redirect | **CONDITIONAL** | var+secret 對齊；Console 人工確認建議 |
| G6.3 | Admin secrets | **PASS** | ADMIN_* put；users=0 → bootstrap ready |
| G6.3b | Admin DNS | **FAIL／ops human** | `admin.btai.work` 無法解析 — **不阻塞 consumer** |
| G6.4 | Stripe Top-up | **CONDITIONAL** | secrets 存在 |
| G6.5 | 上傳同意／人像政策 | **DEFERRED** | quality-gates unchecked |

**Gate 6 overall：** **CONDITIONAL PASS**（consumer ship）；Admin DNS／法務頁 = 剩餘 human

### Gate 7 — Observability

| ID | 標準 | 狀態 |
|----|------|------|
| G7.1 | Workers Logs production | **PASS in config**（deploy 後生效） |
| G7.2 | request_id | **PASS** |
| G7.3–G7.5 | on-call／tail runbook | **PASS**（本檔） |

**Gate 7 overall：** **PASS**（post-deploy 確認）

### Gate 8 — Deploy + smoke + rollback

| ID | 標準 | 狀態 |
|----|------|------|
| G8.1–G8.2 | 命令／rollback 完備 | **PASS** |
| G8.3 | Pre-deploy 全綠 | **PASS**（§9 final log） |
| G8.4 | Post-deploy smoke | **PASS** | health 200；test-session 404；btai.work 200 + `index-BAJuCr0Q.js` |
| G8.5 | Feature flags | **PASS** | production vars 確認 |

**Gate 8 overall：** **PASS**（已 deploy）

---

## 6. Monitoring、flags、rollback

（與初版相同）Flag：orchestrator／subs **off**；geo **shadow**。Rollback：`npx wrangler rollback --env production --config wrangler.jsonc`；Pages Dashboard 回滾。

---

## 7. Deploy runbook

### 7.1 前置（已完成）

- wrangler whoami OK  
- secret list：**無** `TEST_SESSION_SECRET`；**有** `ADMIN_LOGIN`／`ADMIN_PASS`  
- focused vitest 123 PASS；lifecycle／eval／incident PASS  

### 7.2 Exact commands

```bash
npm run db:migrate:remote
npx wrangler deploy --dry-run --env production --config wrangler.jsonc
npm run deploy
# 記錄 Version ID

VITE_API_URL=https://api.btai.work/v1 npm run build --prefix apps/web
npx wrangler pages deploy apps/web/dist \
  --project-name=btai-work-mainsite \
  --branch=main \
  --commit-dirty=true
# 勿跑 coming-soon:deploy
```

### 7.3 Smoke

```bash
curl -sS https://api.btai.work/v1/health
curl -sS -X POST https://api.btai.work/v1/auth/test-session \
  -H 'content-type: application/json' -d '{"secret":"x"}'
# expect 404
# spot-check https://btai.work — bundle 含 api.btai.work/v1
```

---

## 8. Remaining（非阻塞 consumer ship／需 Bernard）

| # | Item | Owner |
|---|------|-------|
| 1 | 正式 ToS／Privacy／Content／上傳同意頁（法務審定正文） | Product／legal |
| 2 | Cloudflare DNS：`admin.btai.work` → Admin Pages／Worker | Ops |
| 3 | GAP-05 secrets 輪換（何時要做） | Ops（accepted until then） |
| 4 | Google Console redirect 再確認 | Ops |
| 5 | 可選：`npm audit fix` hono moderate | Eng |
| 6 | 補 CI workflows | Eng |

**先前阻塞（已關閉）：** B9 PARTIAL · Security awaiting · ADMIN_* missing · Gate 2 fresh re-run · Gate 3 live Capture · dirty-tree 未審核

---

## 9. Pre-deploy verification log（final coordinator）

| Check | Result |
|-------|--------|
| Wrangler login | OK |
| Secret names | 無 TEST_SESSION；**有** ADMIN_* |
| Health（pre） | 200 production；mock/scripted false |
| test-session | 404 |
| admin_users COUNT | 0（bootstrap 靠新 secrets） |
| `admin.btai.work` DNS | fail（non-blocking） |
| lifecycle-check | **PASS** 12/12 |
| official-tools-eval | **PASS** 9/9 |
| incident-run | **PASS** open=[] |
| focused vitest | **PASS** 11 files / 123 tests |
| npm audit | 1 moderate（hono）；0 critical/high |
| B9／D3／Security | sibling **PASS** |
| Git | dirty accepted ship；**不** commit／push |

---

## 10. Final decision line

```
READY TO DEPLOY: YES — DEPLOYED
API Version ID: f77439a0-69f6-4227-82de-70625c65e7d2
Pages Production: 92954686-a413-4510-b5ff-1e580fdf0324 → https://btai.work
  preview: https://92954686.btai-work-mainsite.pages.dev
SMOKE: health 200 production mock/scripted false; test-session 404;
       web 200 + index-BAJuCr0Q.js (863387B) → api.btai.work/v1 ×3; no localhost
ROLLBACK API: npx wrangler rollback --env production --config wrangler.jsonc
ROLLBACK Pages: Dashboard → btai-work-mainsite → prior deployment (e.g. 681d938b…)
FOLLOW-UP (Bernard): admin.btai.work DNS; formal ToS/Privacy; GAP-05 when ready
```

---

## 11. 變更日誌

| 時間 | 變更 |
|------|------|
| 2026-08-07 | 建立本計畫；初判 NOT READY |
| 2026-08-07 | **Final coordinator**：B9／D3／Security → PASS；重跑 lifecycle／eval／incident／vitest；put ADMIN_*；Gate 6 法務／Admin DNS 標 human non-block；**READY TO DEPLOY** |
| 2026-08-07 | **DEPLOYED**：Worker `f77439a0-…`；Pages mainsite production（deployment `92954686-…`／先前 `b15710f4-…`）；smoke PASS（custom domain JS 傳播後 OK）；未 git commit／push |
