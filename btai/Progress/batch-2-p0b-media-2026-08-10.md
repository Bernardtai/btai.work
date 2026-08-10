# 批次 2 — 结果

> 位置：`btai/Progress/batch-2-p0b-media-2026-08-10.md`
> 范围：P0-B 附件 honesty 补洞 + P0-A/P0-I 媒体基线/telemetry。**已部署生产 v1.1.0 并验证。**

## ⭐ 已上线生产
- **部署**：v1.1.0 → `wrangler deploy --env production`（Version ID `93a78634-95c1-4121-8a00-909a9a2660c5`）
- **生产验证**：`api.btai.work/v1/health` → `{"ok":true,"version":"1.1.0","environment":"production"}`
- **git**：commit `9c2891e`，tag `v1.1.0`，已 push main + tag
- **门禁**：lifecycle 12/0 · eval 9/9 · 全量 vitest **1097 passed / 2 skipped（180 files）**

## 交付
| 项 | 文件 | 说明 |
|----|------|------|
| **P0-B** degraded 附件永不 CTA | `worker/src/chats/service.ts` + 测试 | 条件从 `(!turnResult \|\| no_match)` 放宽为只要 `degraded_notice` 就强制 Grill（build_crew_cta:false），加 `alreadyAskingDegraded` 防覆盖守卫 |
| **P0-A/I** provider telemetry | `worker/src/telemetry/provider-events.ts` + test | PII 过滤（key/secret/user/email 黑名单）、结构化 `[btai-telemetry]` 事件、内存计数器；runware(429/5xx/poll-timeout) + openrouter(429/5xx) + timeouts(TASK_WALL) 埋点 |
| P0-A 媒体基线 | `scripts/media-baseline.mts` + `btai/Research/media-baseline-P0A-P0I.md` | dry-run 写模板、`--run` 门控防 CI 误触发、无伪造数字；live harness 待 staging Credits（诚实占位） |

## 关键经验
1. **jcode 自报"全绿"不完全可信**：独立跑 `workflow-examples.test.ts` 发现 1 个失败——但根因是我部署时 `source .env` 把 `OPENROUTER_API_KEY` 导入会话，导致 live 测试打到真实 API。去掉 key 后全绿。**教训：测试必须 `env -u OPENROUTER_API_KEY` 跑，避免 live 测试污染结果。**
2. jcode 又出现最终报告卡顿，以磁盘代码+我方独立验证为准。
3. P0-B 修复正确性由我方独立验收确认（放宽条件 + 防覆盖），并全量回归通过。

## 批次 1-2 累计
- 生产：v1.0.1 → v1.1.0
- 修复：zh PDF CJK（I-P0b）、catalog seed（BUG-001）、P0-B 附件 honesty、P0-A/I telemetry+媒体基线
- 已建立 git baseline 回滚锚点 + 每批独立 tag/部署纪律
