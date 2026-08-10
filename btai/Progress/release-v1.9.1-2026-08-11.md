# Release — v1.9.1（生产部署 + post-production 验证）

> 位置：`btai/Progress/release-v1.9.1-2026-08-11.md`
> 类型：patch（稳定修复，仅 worker）
> 部署者：btai-v2 Hermes 会话

## 为何出 v1.9.1
`61a1e80`（`worker/src/queue/inline.ts` drain 加固 + `@types/node` 类型洁净）是 **v1.9.0 release（tag `631b64d`）之后** 才提交的 worker 变更，未上线。前端无待发布变更（`v1.9.0` 已含全部前端），故本次**只 deploy worker，不重推 Pages**。

**判误修正**：初期误把 `eeee590` 当 v1.9.0 基线；实际 tag `v1.9.0` 指向 `631b64d`。以 `git tag` 为准。

## 门禁（全部绿）
- full vitest：**188 files / 1172 passed / 2 skipped**
- lifecycle：通过（12/12）
- assistant eval：**100%**（各 crew 全绿）

## release.sh 1.9.1 流程
| 环节 | 结果 |
|---|---|
| bump | `app-version.ts` + `package.json` → 1.9.1 |
| commit/tag/push | commit `9bfe0aa` "release: v1.9.1" · tag `v1.9.1` · origin main 已同步 |
| deploy | wrangler upload 2.87s · worker version id `e3dec707-99f5-49e5-a8b8-5e60baab1d85` |
| verify health | **version: 1.9.1, production, ok:true** |

生产绑定确认：`GEO_ROUTING_MODE=shadow`（待办未动）、`GOOGLE_REDIRECT_URI=https://api.btai.work/v1/auth/google/...`、`SUBSCRIPTIONS_ENABLED=off`、`GENERATION_ORCHESTRATOR=off`。

## Post-production 验证（v1.9.1，实际探测非仅 health）
| 层 | 结果 |
|---|---|
| `/v1/health?db=1` | 200 · 1.9.1 · db.ok:true · mock:false |
| 目录 `crews`/`workers`/详情×2 | 200，数据完整（i18n 三语 + steps 专家列 + 真实 MP4 sample） |
| 认证 fail-closed ×5 (`/auth/session` `/wallet` `/tasks` `/bootstrap` `/chats`) | **全部 401** |
| OAuth `/auth/google/start` | 302 → Google，真实 client_id + redirect 正确 |
| legacy `/api/*` | 404 退役 |
| 前端 `btai.work` | 200（85ms） |

## git 最终态
`main` @ `9bfe0aa`（release v1.9.1），tag `v1.9.1`，工作树 clean，已 push origin。

## 未覆盖（下一步候选）
- 真实 Google OAuth 登录 + 生产 crew 生成（黑盒 smoke test）——生产 `test-session` fail-closed 404，需真人授权
- GEO shadow→enforce（等 shadow 遥测）
- ~70 测试夹具类型错误（非阻塞）