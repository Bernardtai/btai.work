# 批次 3 — 结果

> 位置：`btai/Progress/batch-3-chatlist-2026-08-10.md`
> 范围：用户 3 项需求（会话列表无限滚动 + 置顶分组 + 部署脚本）。**已全量上线。**

## ⭐ 已上线生产
- **Worker API**：v1.2.0（`release.sh` 自动完成 门禁→版本→commit→tag→push→deploy→验证；Version ID `599a6999-355f-4d54-8ff8-2355d51d53f2`）
- **前端 Pages**：`VITE_API_URL=https://api.btai.work/v1` build → `wrangler pages deploy --project-name=btai-work-mainsite`；生产域名已服务新 bundle `/assets/index-D840NiFW.js`（含改动）
- **git**：commit `ace4589`（release v1.2.0），tags v1.0.1/v1.1.0/v1.2.0，树 clean
- **门禁**：lifecycle 12/0 · eval 9/9 · 全量 vitest **181 files / 1103 passed / 2 skipped**

## 交付
| 项 | 文件 | 说明 |
|----|------|------|
| **无限滚动** | `ChatSessionsList.tsx` | `visibleCount` 初始 20，`.ref-chat-list` 滚到底 +20；session 变更时重置 |
| **置顶分组** | `ChatSessionsList.tsx` + `showcase-components.css` | pinned 在前显示 `chat.pinnedSection` 分组头；无置顶不显示 |
| **i18n** | `i18n.ts` | 新增 `pinnedSection`：Pin/置頂/置顶（三语） |
| **CSS** | `globals.css` + `showcase-components.css` | `.app-history-panel-inner` 改 flex column 让列表独立滚动；分组/加载更多样式 |
| **测试** | `ChatSessionsList.test.tsx`（新，6 tests）+ `chatSessions.ts` 测试辅助 | 先 20、≤20 全显、置顶分组排序、无置顶不显 |
| **部署脚本** | `scripts/release.sh` + package.json `release`/`release:check` | 封装完整 release 纪律，hermes 可 `npm run release -- <version>` 一键部署；`npm run release:check` 只跑门禁 |

## 关键经验
1. **`release.sh` 端到端验证通过**：门禁→bump→commit→tag→push→deploy→`/v1/health` 验证，全自动跑通（生产 v1.0.1→v1.2.0）。
2. **前端与 API 分离部署**：`wrangler deploy` 只发布 worker（API）；前端需 `npm run build --prefix apps/web` + `wrangler pages deploy`（Pages main 分支自动提升为生产域名）。⚠️ **后续 UI 改动必须记得同时部署 Pages，否则前端改动不上线。**
3. jcode 第三次卡最终报告阶段 → 以磁盘代码 + 我方独立 `vitest` 为准（此批 81 个 chat 测试 + 全量 1103 全绿）。

## 批次累计（v1.0.1 → v1.2.0）
- ①I-P0b zh PDF CJK · BUG-001 ②P0-B 附件 honesty · P0-A/I telemetry+媒体基线 ③会话列表无限滚动+置顶分组 · release 脚本
