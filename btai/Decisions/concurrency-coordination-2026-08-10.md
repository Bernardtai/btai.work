# 并发协调 — 与 autonomous 代理分工（2026-08-10）
> 位置：`btai/Decisions/concurrency-coordination-2026-08-10.md`

## 事实
- Bernard **有意**运行 autonomous **prime-agent + jcode** 代理，并行推进 btai **P0/P1**（它们做 feature 代码 + 独立 release 到生产）。
- 它们是**同一 git 作者（bernardtai）**，同一台机器，active 写 `worker/src/geo/`、`apps/web/src/i18n.ts`、`NeedsRequotePanel.tsx` 等。
- **已发生的冲突**：我 release 时撞 tag（v1.4.0 被代理先发布 = `f6b98be`，含 P0-C/CrewCtaProjection）。

## 协调规则（务必遵守）
1. **发布前必查**：`git status` + `git tag` + `git ls-remote origin refs/heads/main`，确认没有别的代理在写同一源文件 / 已打同一 tag。若 active → 让路。
2. **分工**：代理做 **P0/P1 feature 代码 + release**（P0-C 已 v1.4.0 上线；P0-D geo 人话进行中）。Hermes 专注 **coordinaation / verification / Obsidian SSOT / 非冲突后端项**。
3. **不碰**代理正在写的文件（geo/filter.ts、i18n.ts、NeedsRequotePanel.tsx、ChatScreen.tsx、CrewCtaProjection*）。
4. **git 干净化**：若我的 release 造成本地未推送 junk commit/tag，用 `git reset --soft <their_commit>` 对齐远端、unstage 多余文件，**不动**它们的 working-tree 改动。
5. 代理完成每批 release 后，我可独立跑 `env -u OPENROUTER_API_KEY npx vitest run` + lifecycle + eval **验证其无回归**（它自报不一定可靠）。

## 当前状态（coordinate 后）
- 本地 HEAD = 远端 main = `f6b98be`（代理 v1.4.0，含 P0-C）。生产 v1.4.0 healthy。
- 我的 index clean；代理 P0-D working-tree 改动完好保留（NeedsRequotePanel、i18n、geo/filter、geo-policy.test）。
- 我的 release 脚本中断遗留已清理（junk `e71fea2` 已 soft-reset 掉）。

## 我接下来的角色
- 不抢写 feature 源文件；做验证（proxy 每批 release 后跑门禁+全量测试）+ SSOT 更新 + 报告。
- 待代理发布 P0-D 后，验证生产；继续更新 P0/P1 完成度到 SSOT。
