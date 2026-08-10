# P1-A + P1-E — geo auto-remap + region→NEEDS_REQUOTE（结果）

> 位置：`btai/Progress/p1ae-auto-remap-2026-08-10.md` · 生产 v1.8.0

## Owner §F 决策（2026-08-10）
**AUTO-REMAP（非 suggest-only）**：geo 挡住的 Worker 自动改用同 capability class 等价 Worker + 重计价 + 透明 notice（Role-forward，不静默跨模型/改交付物）。无等价候选 → `WORKER_GEO_UNAVAILABLE` / `NEEDS_REQUOTE`（P0-D 人话）。

## 交付
| 文件 | 改动 |
|------|------|
| `worker/src/geo/auto-remap.ts`（新） | `autoRemapDeniedWorkers`：同 class+runtime_ready+geo-eligible 候补排序，返回 remaps + remaining_denied；`computeShadowRemaps` 供 shadow 遥测 |
| `worker/src/geo/auto-remap.test.ts`（新） | 9 tests：remap 命中/无候选/同 class/role-forward |
| `worker/src/quotes/service.ts` | Quote 时接线 auto-remap；QuoteRecord 增 `geo_remap_notice`（Role-forward"Used an equivalent role…"）；shadow 模式 `emitProviderEvent(geo_shadow_remap)` 只遥测不改行为（`GEO_ROUTING_MODE=shadow` 保持） |
| `worker/src/quotes/routes.ts` | 接线 + 错误码 |
| `worker/src/geo/index.ts` | 导出 auto-remap |

## 验证
- geo/quotes vitest：57 passed（含 auto-remap 9 + shadow HK 不 remap）
- 全量：**185 files / 1159 passed / 2 skipped**；lifecycle 12/0；eval 9/9
- 生产：API **v1.8.0** healthy

## 关键：GEO_ROUTING_MODE 时机（已确认，保持 shadow）
- 本实现**默认 shadow**：auto-remap 现在只**计算 + 遥测仿假**（`[btai-telemetry] geo_shadow_remap` 会打印用哪区会 remap 谁），**不真正改变生产行为**。
- **何时切 enforce**：先观察 shadow 日志（HK/unknown 会 remap 命中率、remaining_denied 是否爆炸）验证矩阵 → 再单独 release 把 wrangler `GEO_ROUTING_MODE` 从 `shadow` → `enforce`（真实开始按地区 remap/deny）→ 冒烟 HK/unknown + `/v1/health`。若 remap 异常可回滚 shadow。

## 如何 shadow 验证（下一步）
1. 让测试/暂存以 `GEO_ROUTING_MODE=shadow` 跑 Quote，抓 `[btai-telemetry]` `geo_shadow_remap` 事件：`remaps_count` / `denied_count` / `country` / `market_tier`。
2. 确认真实用户流量下 remap 命中合理、无 silent 跨 model、remaining_denied 有 PATH（→NEEDS_REQUOTE）。
3. 达标后再切 enforce。

## P1 累计
- ✅ P1-A（geo auto-remap HK 矩阵，shadow-ready）· P1-E（region→NEEDS_REQUOTE 路径）
- ⏳ P1-B（§F 已裁決 auto-remap ✅）· P1-C（health 表面化）· P1-D（planner allowlist）· P1-F/G（Waiting 状态，P0-D 已部分落地）
