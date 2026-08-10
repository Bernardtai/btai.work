# P0 / P1 执行计划（增强循环批次概览）

> 位置：`btai/Decisions/p0-p1-execution-plan-2026-08-10.md`
> 对齐：`final-plan-five-pillars` × `roadmap-smooth-crew-reliability` P0/P1。
> 状态：逐项用 jcode 执行，每批过门禁+release 部署。滚动问题修复为 2026-08-10 新增。

## 已完成（截至 v1.3.0）
| 项 | 生产 |
|----|------|
| I-P0b zh PDF CJK · BUG-001 | v1.0.1 |
| P0-B 附件 honesty · P0-A/I telemetry+媒体基线 | v1.1.0 |
| 会话列表无限滚动+置顶分组 · release 脚本 | v1.2.0 |
| **桌面历史面板内联滚动** + **隐藏滚动条** | **v1.3.0**（本次） |

## P0 剩余
| ID | 内容 | 落点 | 状态 |
|----|------|------|------|
| **P0-C** | CTA/Quote 短投影 UI（objective/deliverable/assumptions/avoid） | ChatScreen + CrewCtaProjection | 🔄 jcode 执行中 |
| P0-D | geo remap/deny 人话（三语，**不改 §F 政策**） | geo/quotes 文案 + 前端 | 待 |
| P0-E | hard-mux production 可观测 + 用户错误句 | dependency-quote-gate + i18n | 待 |
| P0-F/G/H | 进度 k/N + 专家列 + 步骤人话日志（Kimi steal，无 Computer） | WorkerRunSequence/TaskPage | 待 |

## P1 剩余
| ID | 内容 | 落点 | 状态 |
|----|------|------|------|
| P1-A | geo plan `13` 产品契约（HK 矩阵，Quote 前同 class remount+重计） | geo/quotes | 待 |
| P1-B | Owner §F 裁決（auto vs suggest）——需 Bernard 决策 | CONTEXT/ADR-0015 | 待 Owner |
| P1-C | provider/binding health 表面化（Role-forward） | Admin/内部 | 待 |
| P1-D | Planner allowlist = runtime_ready ∧ ¬circuit ∧ geo-eligible | planner | 待 |
| P1-E | region/geo → NEEDS_REQUOTE live 路径 | quotes/tasks | 待 |
| P1-F | 专家 Waiting 状态＝geo/health 诚实 | 步骤列 | 待 |
| P1-G | 产能 Waiting＝公平排队语汇 | 前端 | 待 |

## 执行顺序（推荐）
1. **P0-C**（CTA 投影）——进行中
2. **P0-D**（geo/产能人话，只文案不改政策）
3. **P0-F/G/H**（进度 k/N + 专家列 + 步骤日志）
4. **P0-E**（hard-mux 可观测）
5. **P1-E/A**（NEEDS_REQUOTE 地区路径 + geo HK 矩阵）
6. **P1-F/G**（Waiting 状态语汇）
7. **P1-C/D**（health 表面化 + planner allowlist）
8. **P1-B** 需 Bernard 裁決 Owner §F 後才能動行為

## 非目标
无 Ovis VPS · Adaptive · CF/Kimi Computer · 框架替换 · ADR-0013 扩 · 第13 crew · silent cross-model · VPN/US · 多 key 刷限 · 生产 DO Gate（P3-H）

## 依赖提醒
- **前端改动必须同时部署 Pages**（`wrangler deploy` 只发 worker API）
- P1-B 需 Owner 裁決；P1-A 需 §F 定案
- P0-A/I 媒体 live 基线需 staging Credits（脚本已就绪，`npm run media:baseline -- --run`）
