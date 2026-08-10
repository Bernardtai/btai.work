# Production Readiness Assessment — btai.work（2026-08-10）

> 位置：`btai/Decisions/production-readiness-2026-08-10.md`
> 目的：回答"现在能不能稳定上生产？（能）／还差什么才叫 production-ready？（清单）"

## 一句话结论
**核心功能已稳定且在线上（v1.9.0），自动化验证全绿。** 但"production-ready"严格意义上被**工程内噪音 + 外部 ops 项 + 若干 flag/决策**档着。下面给逐项证据 + 待办。

## ✅ 已稳定（证据）
| 维度 | 状态 | 证据 |
|------|------|------|
| 全量测试 | **188 files / 1172 passed / 2 skipped** | `npm run test`（多次重跑绿；仅一次 3 tests flaky 于 official-crew-ledger-orchestration，重跑即绿） |
| 官方 Crew lifecycle | **12/12 PASS** | `npm run crew:lifecycle-check` |
| Assistant tools eval | **9/9 PASS** | `npm run assistant:official-tools-eval` |
| 生产 | **v1.9.0 healthy**，`api.btai.work` | `/v1/health` |
| P0 全部 + P1 core | 已上线 | auto-remap · geo人话 · CTA投影 · telemetry · 进度k/N |
| Credits 硬不變式 | fail-closed，Assistant Δ0 | 尚无回归 |

## ⚠️ 工程内噪音（不阻塞部署，但非"干净"）
1. **`tsc --noEmit` 有既有 `@types/node` 配置噪音**：`node:*` 导入、`process`、`ImportMeta.url`。根因=tsconfig `types:["@cloudflare/workers-types"]` 未含 `@types/node`（测试跑在 node，worker 用 nodejs_compat 运行时 `process` 可用）。**不阻塞** wrangler/esbuild 部署。修法：不混入 worker 类型的前提下，要么加 `@types/node`（有冲突风险），要么把 `*.test.ts` 拆独立 tsconfig。
2. `tasks/service.ts` 用 `process.env.BTAI_*_HARD_CAP_USD` —— 在 worker（nodejs_compat）下**可用**，未定义时回落默认硬上限，**非崩溃**。已核查。

## 🚧 真正 blocking "promotion" 的外部 ops 项（既定 open，非工程）
从 production-acceptance-checklist / BAE README 沿用：
| 项 | 影响 | 需行动 |
|----|------|--------|
| `admin.btai.work` **DNS** 未配置 | 运营后台不可达 | 配 DNS/CNAME |
| **ToS / Privacy** 未正式发布 | 合规阻塞（尤其 credits/订阅） | 起草+发布 |
| **GAP-05 secrets 轮换** 时机未定 | 密钥风险 | 定轮换策略 |
| **Google OAuth redirect** 人工确认 | 登录稳定性 | 确认 production redirect 正确 |

## ⚠️ Flag / 决策（上生产的开关）
| Flag | 现值 | 建议 |
|------|------|------|
| `GEO_ROUTING_MODE` | shadow | 等 shadow 遥测验证后 → enforce（P1-A ready） |
| `SUBSCRIPTIONS_ENABLED` | off | 订阅变现未上；MVP 期保持 off 可接受 |
| `ATTACHMENT_TO_MARKDOWN` / OCR | off | OCR Hybrid 未上；诚实 partial 已兜底 |
| `GENERATION_ORCHESTRATOR` | off | 长媒体 legacy；ADR-0013 pilot only（正确） |

## 🎯 若要"production-ready"，建议优先级
1. **外部 ops**（最实质）：admin DNS · ToS/Privacy · GAP-05 轮换 · OAuth 确认 —— 4 项多为配置/文档，不必写代码。
2. **类型洁净**（可选低风险）：拆测试 tsconfig 或加 @types/node（需验证不破坏 worker build）。
3. **flaky 测试加固**：official-crew-ledger-orchestration 的 provider-fail 时序测试加宽/隔离。
4. **版本纪律收尾**：git 有一未推送重复 release commit（本地 eeeee590）可清；确认每版 tag/Health 一致。
5. **enforce 切换**：按 shadow 验证节奏单独 release。

## 关联
[[production-acceptance-checklist]] · [[final-plan-five-pillars]] · [[owner-sf-auto-remap]] · [[p0-p1-completion-plan]]