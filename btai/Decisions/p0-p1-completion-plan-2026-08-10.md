# P0 + P1 完成计划（roadmap-smooth-crew-reliability）
> 位置：`btai/Decisions/p0-p1-completion-plan-2026-08-10.md`
> 目标：完成最终计划五支柱对应的 **P0 全部 + P1 全部**，对齐 final-plan 与 roadmap。

## P0 — Smooth & fail-honest
| ID | 项 | 状态 | 说明 |
|----|----|------|------|
| P0-A | 长媒体 smoke + 诚实文案 | ⚠️ 半 | telemetry+基线脚本已建（batch2）；真实 smoke 需 staging Credits |
| P0-B | 附件 honesty 闸 | ✅ 完成（batch2 v1.1.0） | degraded→no-CTA hardening |
| P0-C | CTA/Quote 极短投影 UI | 🔴 TODO | API 已送 `ConsumerTaskContract`，UI 未渲染 |
| P0-D | geo/remap/deny 人话 | 🔴 TODO | API copy 有；前端 Waiting 面 + i18n 文案 |
| P0-E | hard-mux 可观测 + 用户错误句 | 🔴 TODO | fail-closed 已接；prod metric + 文案缺 |
| P0-F/G/H | 进度 k/N + 专家列 + 步骤日记 | 🔴 TODO | server 已暴露 progress/steps；UI 未做 k/N/专家列 |
| P0-I | Provider/媒体可靠性基线 | ⚠️ 半 | 429/5xx/poll-timeout telemetry 已接（batch2）；真实基线表待填 |
| 桌面滚动+隐藏条 | — | ✅ 完成（batch4 v1.3.0） | 用户专项 |

## P1 — Regional availability & crew creation resilience
| ID | 项 | 状态 |
|----|----|------|
| P1-A | geo `13` 产品契约（HK 矩阵） | 🔴 TODO（需 Owner §F 判别） |
| P1-B | Owner §F 裁决（auto-remap vs suggest） | 🔴 需 Bernard |
| P1-C | provider/binding health 表面化 | 🔴 TODO |
| P1-D | planner allowlist（runtime_ready∧¬circuit∧geo） | ⚠️ 契约已有；geo flag 是 shadow |
| P1-E | NEEDS_REQUOTE 地区路径 | ⚠️ 后端已有；live 实证缺 |
| P1-F | 专�Ist Waiting 状态（geo/health） | 🔴 TODO（与 P0-G 专家列联动） |
| P1-G | 产能 Waiting 语汇 | 🔴 TODO（与 P0-D 联动） |

## 执行批次建议
- **批次 A（P0-C）**：CTA 短投影 UI（前端，复用 API taskContract）
- **批次 B（P0-D + P0-E）**：geo/deny/capacity 人话 + hard-mux 用户错误句（i18n + 前端 + 少量 backend metric）
- **批次 C（P0-F/G/H + P1-F/G）**：进度 k/N + 专家列 + Waiting 状态（前端 big chunk）
- **批次 D（P1 backend）**：geo 13 enforce、allowlist、NEEDS_REQUOTE live、health surface（backend + 测试）
- **P1-B**：需 Bernard 裁决 Owner §F → 阻塞 P1-A 录入

## 非目标
无 Ovis VPS · Adaptive · Computer · 框架替换 · ADR-0013 扩 allowed · 第13 crew · silent swap
