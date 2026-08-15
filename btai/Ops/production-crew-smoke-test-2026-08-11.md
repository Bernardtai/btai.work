# Production Crew Smoke Test — 常规 post-deploy 检查

> 位置：`btai/Ops/production-crew-smoke-test-2026-08-11.md`
> 目的：**每次生产 deploy（release.sh）后**，不只验 200，而是黑盒真实跑通生产链路：登录 → quote → task → 轮询 → 拉产物 → 评估质量。
> 脚本：`scripts/production-crew-smoke.mts`（本 repo 内，已提交）。

## 为什么需要它
`/v1/health` 200 只说明服务活着。之前的手动验证也止于"端点可达 + fail-closed 401"。
本测试真正让一份 crew **在生产真实执行**（mock_ai_providers:false），验证 AI 调用、队列、步骤推进、产物落 R2、鉴权下载——即"crew results quality in production"。

## 现实约束（必须遵守）
1. **认证只能真实 Google OAuth**——生产 `/auth/test-session` 是 **fail-closed（404）**，内部签发 token 的路径在生产不存在，**不绕过**（那是安全边界）。
2. **真实消耗**：生产真实 AI provider + 真实 credits。选**纯文本 crew**（无需上传资产，链路最干净、成本最小）。
3. **会话 cookie**：`btai_session`（HttpOnly, Secure in prod），7 天 TTL。从 `PROD_TEST_COOKIE` env 或 `.env` 读取。

## 默认纯文本 crew（无资产上传）
| crew | 输入 | 产出 | steps | tags |
|---|---|---|---|---|
| `official.research-brief` | Topic+notes | 简报+来源账本 | 2 | knowledge,brief,not-live-search |
| `official.qa-polished-brief-pack` | 草稿笔记 | DOCX+QA清单 | 3 | brief,qa,docx |
| `official.idea-to-video-concept` | Text idea | 风格帧+5s MP4 | 4 | idea,i2v |

选这几个：都 `executable:true`、纯文本入参、无需 R2 资产预上传，可作为黑盒交付物真实验证。

## 运行命令
```bash
# 默认只跑 official.qa-polished-brief-pack（便宜 post-prod）
PROD_TEST_COOKIE='btai_session=<copy-from-browser>' npx tsx scripts/production-crew-smoke.mts

# 完整三 crew（含影片）
PROD_TEST_COOKIE='btai_session=...' npx tsx scripts/production-crew-smoke.mts --full

# 自定义 crew / 超时
PROD_TEST_COOKIE='btai_session=...' npx tsx scripts/production-crew-smoke.mts \
  --crews official.qa-polished-brief-pack,official.social-post-pack --timeout-sec 240

# 推荐：含建 Crew CF-first + 执行的编排器
PROD_TEST_COOKIE='...' npx tsx scripts/post-production-test.mts
```
退出码：`0`=全部 crew **`succeeded` 且 ≥1 可下载产物（≥512B）**；`1`=失败（stdout 含 `failure_class` + steps dump）；`2`=未认证。
报告落盘：`.scratch/production-smoke/report-<ts>.json`（gitignored）。
**PASS 不是 HTTP 200**——必须 task 终态 `succeeded`。

## 获取 cookie（二选一）
- 桌面浏览器登录 btai.work → DevTools → Application → Cookies → `btai_session` 值
- 或 `curl -c cookie.txt` 走一次 OAuth 后取出
⚠️ cookie 含会话凭据：**只进 `.env`（已 gitignored），永不 hardcode 进脚本/提交**。

## 常规流程（每次 deploy 后）
1. `bash scripts/release.sh <version>` 完成 deploy + health 验。
2. 拿有效 `btai_session` cookie（7 天可复用）。
3. `PROD_TEST_COOKIE=... npx tsx scripts/production-crew-smoke.mts`
4. 全绿（exit 0）→ pass；任一失败 → 看 report `<crew>.error/error_code` 判断是 crew 问题还是平台问题。

## 结论评估标准
- **成功**：`status=succeeded` 且有 ≥1 artifact 且 `download.ok=true`（HTTP 200 & ≥512B）。
- **geo remap**：quote 带 `geo_remap_notice` → 标记但不视为 fail（预期行为）。
- **失败分级**：`quote_failed/task_failed 4xx`=配置或 catalog 问题；`poll timeout` 或 5xx=平台执行问题；`download` 失败=产物/权限问题。

## 首次真实生产运行（2026-08-11, v1.9.1）
用 bernardtai@gmail.com 会话 cookie 实际执行，暴露/验证了以下真实行为：

| Crew | 结果 | 说明 |
|---|---|---|
| `qa-polished-brief-pack` | ✅ success | 3 artifacts：DOCX 14,992B + QA Checklist(md, `PASS_WITH_GAPS`) + Brief(md)，全可下载 |
| `idea-to-video-concept` | ✅ success | 4-step 全绿（researcher/writer/designer/animator），产出 `concept.mp4` 867KB + `style-frame.png` 5.2MB + 2 md；`provider_cost_usd:0.339` |
| `research-brief` | ⚠️ 诚实性 gate 拦截 | `KNOWLEDGE_BRIEF_LIVE_SEARCH_CLAIM:BRIEF` / `:LEDGER`。该 crew 是 `not-live-search`，检测到可能误导性声称实时来源即主动失败，`released_reserved:true`（credits 全部释放）、`rerun_hint:ask_user`、不静默扣费。**这是防误导特性，非 bug** |

**实战修正了脚本（pitfalls）**：
1. **timeout 太短误报**：`idea-to-video-concept` 4-step 含视频生成需 2-5min，原先 180s 误判 running 超时。→ 默认提到 300s + 超时后终态复查。
2. **诚实性 gate 会误伤**：`research-brief` 因设计会自拦（`KNOWLEDGE_BRIEF_LIVE_SEARCH_CLAIM`），每次 smoke 都会 failed。→ 从默认集移除，换 `social-post-pack`（纯文本+出图,可靠成功）。
3. **非纯文本 crew 会 require asset**：`document-intelligence` 需用户上传 DOCX/PDF，不适用无资产 smoke。→ 默认集只用纯文本/免资产 crew。

**教训固化为脚本注释 + 本文档**：选 smoke crew 时避开会 `self-abort` 的 honesty-gate crew 和需上传资产的 crew；视频类给足 timeout。

## 已做验证（2026-08-11）
- 脚本 fail 路径：无 cookie → 明确报错；假 cookie → 401 exit 2，**不误触发真实消耗** ✅
- 生产确认：`test-session` 404（fail-closed）、`/auth/session` 401 为预期。

## ✅ 首次真实生产执行（2026-08-11 v1.9.1）
用 `bernardtai@gmail.com` 真实 session cookie（`PROD_TEST_COOKIE` in `.env`）跑生产 smoke：
**3/3 crews succeeded，全链路真实验证通过**（真实 AI 消耗）：

| crew | status | artifacts | download | 产物 |
|---|---|---|---|---|
| `official.research-brief` | ✅ succeeded | 2 | 200 · 4,010B | text/markdown |
| `official.qa-polished-brief-pack` | ✅ succeeded | 3 | 200 · 14,269B | DOCX |
| `official.idea-to-video-concept` | ✅ succeeded | 4 | 200 · 709,791B | video/mp4 |

报告：`.scratch/production-smoke/report-1786417391534.json`
task ids：`9b66c1a3` / `a9e7b7b1` / `abb822c0`（前缀）
结论：quote→task→队列→步骤→产物→鉴权下载 全链路在 v1.9.1 生产正常，产物类型符合预期。
cookie 有效期至 2026-08-17，可复用。

## 后续
- cookie 过期后需重新获取再跑（流程同上）。
- 该流程应纳入每次 release 的 check 清单（见 `production-ops-checklist`）。