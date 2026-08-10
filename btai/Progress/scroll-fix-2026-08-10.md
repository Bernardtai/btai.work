# 滚动修复 — 结果（用户反馈）

> 位置：`btai/Progress/scroll-fix-2026-08-10.md`
> 用户反馈：桌面会话列表滚整个页面而非内联滚动；去掉可见滚动条（移动端已正常）。

## 根因
桌面历史面板（`app-history-panel`）在 `lg:grid min-h-screen` 布局内，frame 未高度约束（`min-h-screen` + `overflow-x-hidden` 只挡横向），导致整页纵向滚动而非面板内部滚动。Chat 屏正确（`app-main--chat` height:100vh overflow:hidden + 内部滚动）。

## 修复（已上线 v1.3.0 + Pages）
1. **AppLayout.tsx**：桌面 frame 约束为 `lg:h-[100dvh] lg:overflow-hidden`；grid `lg:h-[100dvh]`；app-shell-column `lg:min-h-0 lg:h-full` → 三列（sidebar/history/main）都在视口内，各自内部滚动。
2. **showcase-components.css** `.ref-chat-list`：加 `scrollbar-width:none` + `::-webkit-scrollbar{display:none}` 隐藏可见滚动条（Firefox/WebKit）。

## 验证
- `npm run build --prefix apps/web` → 通过
- chat+layouts vitest → 81 passed
- 生产：API v1.3.0（release 脚本自动部署）；前端 Pages 部署（新 bundle index-D840NiFW.js 已服务）