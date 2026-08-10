# 版本管理 / 部署纪律 — 分析与建议（草稿）

> 位置：`btai/Decisions/version-deploy-discipline-2026-08-10.md`
> 性质：**草稿 / 建议** — 待 prime-agent 报告 B 补充后定稿，并需 Bernard 确认后执行。

## 现状（实测）
| 维度 | 现状 |
|------|------|
| 部署命令 | `npm run deploy` → `wrangler deploy --env production`（production 已 live，v1.0.0） |
| 版本来源 | `app-version.ts` 的 `export const APP_VERSION = '1.0.0'`（字符串）；显示于 `/v1/health` 与 Profile UI |
| package.json version | `1.0.0`（与 APP_VERSION 当前一致，但**两者无自动同步**） |
| git | `main`，origin `Bernardtai/btai.work.git`，**仅 1 个 initial commit，无 tag** |
| 未提交 | 31 个文件改动 + 22 个未追踪文件（含 btai/ vault、enhancement 文档、e2e） |
| secrets | `scripts/setup-secrets.sh` 从 `.env`/`.dev.vars` push 到 Cloudflare |
| CI/CD | **无**（纯手动 wrangler deploy） |

## 痛点
1. 版本号只是静态字符串，`app-version.ts` / package.json / git tag 三者易失联。
2. 没有任何 baseline commit / tag → 无法回滚到"上一个已知良好版本"，也无法区分"哪次改动进了生产"。
3. 生产跑的是 2026-08-07 部署的版本；工作区累积了大量未提交演进（geo / bounded-assistant / catalog 更新）。**直接 deploy 会把整批未提交改动一次推上生产**——表面很大、难逐项验证。

## 建议（待确认）
### 版本策略
- **单一版本源**：接受 `app-version.ts` 为权威字符串；新增 package script 或脚本在部署时同步到 package.json 与 git tag（`vX.Y.Z`）。
- **版本命名**：沿用 semver。修复 = PATCH、新功能/支柱工项 = MINOR、架构/契约破坏 = MAJOR。
- 每次向 production 部署前：bump version → 跑全量测试绿 → commit → tag。

### git 纪律
- 先建立 **baseline commit**：把当前已测的工作区（cumulative evolution）作为基线提交，作为回滚锚点。
- 后续迭代：功能分支 → commit（含版本 bump）→ 测试 → merge main → deploy → tag。
- **btai/ vault**：纳入版本管理（建议提交 notes，但 `.gitignore` 掉 `.obsidian/workspace.json`、`appearance.json`、`graph.json` 等机器相关文件），实现记忆 SSOT 的版本连续。

### 部署流程（目标态）
1. `git checkout -b feat/<pillar>/<id>`
2. jcode 实现 + 调 focused 测试
3. 全量 `vitest run` 绿 + `crew:lifecycle-check` + `assistant:official-tools-eval` 绿
4. bump `APP_VERSION`
5. commit（约定式）→ merge main → `git tag vX.Y.Z`
6. `npm run deploy`（wrangler production）
7. 验证 `api.btai.work/v1/health` 版本号 + 冒烟

### 待 Bernard 决策
- [ ] 是否现在建立 git baseline commit（把当前未提交演进并入版本管理）？
- [ ] btai/ vault 是否纳入 git 追踪（推荐：是，忽略机器配置）？
- [ ] 本循环目标：**每个 fix 批次单独 bump+deploy**，还是**攒一批后一次 deploy**？（推荐：单独，便于回滚定位）
