# Handoff — 新区段：deploy & test production

> 位置：`btai/Progress/handoff-deploy-test-production-2026-08-10.md`
> 交接自：btai-v2 Hermes 会话（P0+P1 已完成并上线）。新区段专注 **部署 + 生产测试**。

## 当前生产状态
- 线上 **v1.9.0**，`/v1/health`：version=1.9.0, production, healthy
- 测试基线：`npm run test` → **188 files / 1172 passed / 2 skipped**；lifecycle 12/12；eval 9/9
- git：origin `main` @ `e180546`，工作树 clean；tag `v1.0.1…v1.9.0`

## 已上线（P0 全部 + P1 core）— 发布命令统一用 `bash scripts/release.sh <version>`
v1.1 telemetry+附件honesty · v1.3 桌面滚动 · v1.4 CTA投影 · v1.5 geo人话 · v1.6 mux观测 · v1.7 进度k/N · v1.8 auto-remap+NEEDS_REQUOTE · v1.9 georemap展示+Waiting 状态

## 关键命令
- release（含门禁+worker deploy+health 验证）：`bash scripts/release.sh <version>`（`--check` 只跑门禁）
- 前端：`VITE_API_URL=https://api.btai.work/v1 npm run build --prefix apps/web` + `npx wrangler pages deploy apps/web/dist --project-name=btai-work-mainsite --branch=main --commit-dirty=true`
- 门禁：`npm run test` · `npx tsx scripts/official-crew-lifecycle-check.mts` · `npx tsx scripts/assistant-official-tools-eval.mts`
- 部署前 source env：`set -a && source .env && set +a`

## 新区段 ① 重点
**并发协调**：另有 autonomous prime-agent/jcode 可能 release P0/P1。**发布前查** `git status`/`git log -3`/`git tag` 防撞版本（v1.8.0/1.9.0 均撞过 tag）。分工：代理写代码，你/我验证。

## 新区段 ② 起点（都在 btai/）
- `Ops/production-ops-checklist-2026-08-10.md`（Google OAuth redirect · Stripe live · admin DNS · ToS/Privacy · GAP-05）
- `Decisions/production-readiness-2026-08-10.md`
- `Decisions/owner-sf-auto-remap-2026-08-10.md`

## 待决策/跟进
- `GEO_ROUTING_MODE` shadow→enforce（等 shadow 遥测后单独 release）
- 剩余 ~70 测试夹具类型错误（非阻塞）
- P0-H phaseLabel 数据接线

## ⚠️ 上线真实 OAuth/Stripe 前
先按 ops checklist 确认 Google redirect + Stripe webhook，否则登录/计费会断。