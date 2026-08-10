# 批次 4 — 桌面内联滚动修复（v1.3.0）
> 位置：`btai/Progress/batch-4-desktop-scroll-2026-08-10.md`

## 问题（用户报告）
1. 桌面 /app 历史面板（会话列表）**滚整个页面**，没像 Chat 屏那样独立内联滚动。
2. 滚动条可见，要去掉。
3. 移动端正常。

## 根因 / 修复
- **根因**：桌面 frame 外层 wrapper 是 `min-h-screen overflow-x-hidden`（未约束高度），grid 内容超高时整页滚动；`.app-main` 已有内部滚动但历史面板没受益。
- **修复（AppLayout.tsx + globals.css + showcase-components.css）**：
  1. 外层 wrapper 加 `lg:h-[100dvh] lg:overflow-hidden` → 桌面 frame 固定视口高度、阻止整页滚动
  2. grid 加 `lg:h-[100dvh]`、`lg:min-h-0`
  3. `app-shell-column` 加 `lg:min-h-0 lg:h-full`（让 main 内部滚动）
  4. `.app-history-panel-inner` 已 flex column → `ref-chat-list`（overflow-y:auto）独立滚动
  5. `.ref-chat-list` 隐藏可见滚动条（`scrollbar-width:none` + `::-webkit-scrollbar{display:none}`）
- **验证**：web build ✓（2.01s）、chat/layouts 测试 81 passed

## 部署（v1.3.0）
- git：commit `8e77dbb release: v1.3.0`，tag v1.3.0（release 脚本中断于 git 后，手动补跑 deploy）
- worker：`npm run deploy` → Version ID `0c60ce52-69ee-48b3-a436-ee10a3cea15b`
- 前端：build → Pages deploy（`https://212c71e4.btai-work-mainsite.pages.dev`）
- 生产验证：worker healthy **v1.3.0**；btai.work 服务新 bundle

## 待办（用户要求：P0-C + 完成 P0 和 P1）
见 `decisions/p0-p1-completion-plan-2026-08-10.md`
