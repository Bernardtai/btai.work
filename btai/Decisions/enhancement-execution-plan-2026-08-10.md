# 增强执行计划 — 综合（Plan→fix&test→deploy&launch）
> 位置：`btai/Decisions/enhancement-execution-plan-2026-08-10.md`
> 性质：综合 `Progress/baseline` + `Research/prime-*` 三报告，落到可执行增强循环。
> 对齐 SSOT：`final-plan-five-pillars-2026-08-10.md`（五支柱）× `roadmap-smooth-crew-reliability`（P0–P4）。

## 一句话
生产已上线且基线健康，但存在 8 个 P0 可修复缺口（其中 zh PDF CJK 静默剥离是最高信任风险的 bug）。本次循环按五支柱顺序，用 **jcode** 修复+测试、`wrangler` 部署到 production，逐步建立版本纪律。

## 基线（实测，2026-08-10）
- 生产 live：`api.btai.work` v1.0.0 + `btai.work` 200
- `crew:lifecycle-check`：官方 12 **PASS**
- `assistant:official-tools-eval`：**9/9**
- 全量 `vitest`：**1079 passed / 1 failed**
- 已知回归：**BUG-001** `seed.test.ts` 断言 42 但 catalog 实际 43 executable worker

## 关键研究结论（prime-agent，已验证自源码）
1. **zh PDF CJK 静默剥离（I-P0b）**：`document-extract.ts:extractPdf` 把 >U+024F 全剥掉 → zh PDF 变空/被误判扫描 → **静默错理解**。最高信任风险。
2. **附件 honesty 闸有洞（P0-B）**：degraded override 只在 `!turnResult || no_match` 触发；若 planner 返回成功 match 且带 CTA，则 degraded 附件仍可能发 CTA。
3. **CTA 短投影（P0-C）**：API 已把 `ConsumerTaskContract` 送到 client（`chatSessions.ts.taskContract`），但 `ChatScreen.tsx` CTA 没渲染摘要。
4. **Geo 生产未 enforce（shadow）**：后端逻辑全在，但 `GEO_ROUTING_MODE=shadow`，产品上 worker 不被阻挡。相关文案/UI Waiting 缺失。
5. **P0-A/P0-I 媒体基线 + 429/timeout telemetry**：完全缺失（fairness 前置）。
6. **P0-F/G/H 进度 k/N + 专�技列**：server 已暴露 `progress_percent` + `steps[]`，UI 没做 k/N 与角色名面板。
7. **P2-C**：eval 9≠12，缺 4 个 official intent。
8. **flag 门控**：OCR enrich / geo enforce / durable long-media / subscriptions 全在 shadow/off；honesty gates 不受 flag 门控（已激活）。

## 版本 / 部署纪律（prime 报告 B + 我方核查）
- 版本唯一源 = `app-version.ts` `APP_VERSION`；package.json 同步；加 drift-guard 测试。
- git：main 保护，功能分支 PR → 测试绿 → merge → tag → `npm run deploy` → `/v1/health` 验证。
- **建议**：先拆解当前 53-entry dirty tree 成逻辑提交（垂直切片代码 / plan 文档 / btai vault），建立回滚锚点。
- **btai/ vault**：纳入 git（追踪 notes，`.gitignore` 掉 `.obsidian/workspace.json`）。

## 执行顺序（推荐）
| 序 | 项 | 支柱 | 规模 | 说明 |
|----|----|------|------|------|
| 0 | **BUG-001** catalog seed 断言 | — | S | 让全量测试全绿（先修这个） |
| 1 | **I-P0b** zh PDF CJK 诚实修复 | ① | S | 消除静默错理解 |
| 2 | **P0-B** degraded⇒no-CTA 补洞 | ①② | S | 附件诚实时时成立 |
| 3 | **P0-A/P0-I** 媒体基线 + 429/503 telemetry | ④⑤ | M | fairness 前置 |
| 4 | **P0-C** CTA 短投影 UI | ② | S–M | 用户看到将产出什么 |
| 5 | **P0-E** hard-mux 可观测 + 用户错误句 | ③④ | S–M | mux 挂≠整站坏 |
| 6 | **P0-D** geo/产能 Waiting 人话 | ⑤③ | M | 只文案不改政策 |
| 7 | **P0-F/G/H** k/N + 专家列 + 步骤日志 | ③ | M | Kimi UX steal，无 Computer |
| 8 | **P2-C** 补 4 个 eval intent | ③ | S | 回归价值高 |

## 非目标（本循环不做）
无 Ovis VPS · Adaptive selector · CF/Kimi Computer · 框架替换 · ADR-0013 扩 allowed · 第 13 official crew · silent cross-model · VPN/US bypass · 多 key 刷限 · 未预留并行的动态开 agent · 生产 DO Gate。

## 待 Bernard 确认（执行前）
1. **git baseline**：是否把当前已测工作区拆成逻辑提交、建立回滚锚点？（推荐：是）
2. **btai/ vault 纳入 git**：追踪 notes + gitignore workspace.json？（推荐：是）
3. **部署节奏**：每个 fix 批次单独 bump+deploy（推荐，便于回滚定位）还是攒批一次 deploy？
4. **首轮范围**：是否按上述顺序 0→8 顺序推进，先完成修复+全量测试绿，再逐批部署？

---
**关联**：[[baseline-2026-08-10]] · [[prime-gap-analysis-2026-08-10]] · [[prime-deploy-vs-state-2026-08-10]] · [[prime-enhancement-plan-2026-08-10]] · [[version-deploy-discipline-2026-08-10]]
