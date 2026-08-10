# btai.work — 项目统一索引（Single Source of Truth 入口）

> 本 vault 是 **btai.work** 项目的统一记忆与 SSOT。所有决策、研究、计划、执行记录以这里为准。
> Hermes profile: `btai-v2`｜同步目录：`/Users/bernard/Desktop/btai_v2`｜生产：`api.btai.work` / `btai.work`

---

## 🎯 一句话定位

AI 媒体创建平台（Cloudflare Workers）。用户忘记模型 · Workers＝能力 · Crew＝可报价 workflow · 平台填缺槽 · 快＋品质＝Quote 选项 · 失败诚实可恢复。

---

## 📌 SSOT 权威文档（索引）

| 文档 | 用途 | 位置 |
|------|------|------|
| `CONTEXT.md` | **MVP 范围 SSOT**（术语/决策/worker 名单） | `btai/CONTEXT.md` |
| `final-plan-five-pillars-2026-08-10.md` | **增强规划 SSOT**（五支柱：OCR/Grill/Plan/Verify/Credits+geo） | `btai/`（本 vault） |
| `roadmap-smooth-crew-reliability-2026-08-08.md` | 执行分期 P0–P4 | `plan/enhncement/bounded-assistant-evolution/` |
| `AGENTS.md` | agent 工程入口 | `btai/AGENTS.md` |

---

## 🗂 项目结构速览

```
/Users/bernard/Desktop/btai_v2/
├── btai/                 ← 本 Obsidian vault（记忆 SSOT）
├── worker/src/           ← Cloudflare Worker（Hono API）
│   ├── chats/            ← Assistant / Grill / Planner
│   ├── geo/              ← 地区路由 (ADR-0015)
│   ├── planner/          ← crew plan
│   ├── quotes/           ← 报价 / Credits
│   ├── tasks/            ← 任务状态机 / NEEDS_REQUOTE
│   ├── wallet/ ledger/   ← Credits 账本
│   └── crew-lifecycle/   ← 官方 crew 生命周期 (ADR-0012)
├── apps/
│   ├── web/              ← React 前端 (Studio)
│   ├── admin/            ← 运营后台 (admin.btai.work)
│   └── desktop/          ← Tauri 2 (macOS)
├── plan/                 ← 规划文档 / worker-catalog.json
├── e2e/                  ← Playwright 端到端
└── scripts/              ← 工具脚本 (lifecycle-check, eval...)
```

---

## 🧭 工作模式（本项目专用）

**增强循环（自动化）：** `Plan → Fix & Test → Deploy & Launch`，多轮迭代。

| 环节 | 工具 | 说明 |
|------|------|------|
| Research / gap 分析 | `prime-agent` | 深研项目+识别缺口 |
| Fix & Test | `jcode` | 修复+测试（官方 crew、用户 crew、worker） |
| Deploy & Launch | `jcode` + `wrangler` | 部署到 Cloudflare production |
| 记忆 | 本 Obsidian vault | SSOT / 决策记录 / 进度 |

---

## ✅ 当前状态快照（2026-08-10 环境建立时）

- **生产已上线**：`api.btai.work/v1/health` → `{"ok":true,"version":"1.0.0","environment":"production"}`
- **官方可执行 Crew**：12 个（无第 13 个；禁止发明）
- **git**：`main` 分支，origin `Bernardtai/btai.work.git`，仅 1 个 initial commit，31 个改动 + 22 个未追踪文件
- **增强计划**：five-pillars 已定稿（决策锁：不做 OvisOCR2 VPS；Hybrid OCR/vision；不重开 Adaptive/Computer/框架替换）

## 📊 增强研究（prime-agent 2026-08-10 已完成）

| 文档 | 内容 |
|------|------|
| `Research/prime-gap-analysis-2026-08-10.md` | 五支柱 × P0–P4 逐项 code-truth 对照（honest 标签） |
| `Research/prime-deploy-vs-state-2026-08-10.md` | 版本/部署现状 + 纪律建议 |
| `Research/prime-enhancement-plan-2026-08-10.md` | 8 个 P0 fix 项（验收式） |
| `Decisions/enhancement-execution-plan-2026-08-10.md` | **综合执行计划（本循环 SSOT）** |
| `Decisions/version-deploy-discipline-2026-08-10.md` | 版本/部署纪律（草稿） |
| `Progress/baseline-2026-08-10.md` | 实测基线（lifecycle 12/12 · eval 9/9 · vitest 1079/1） |

## 🔗 相关
[[AGENTS]] · [[CONTEXT]] · [[final-plan-five-pillars-2026-08-10]] · [[enhancement-execution-plan-2026-08-10]]
