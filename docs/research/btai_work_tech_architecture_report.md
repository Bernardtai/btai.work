# btai.work 技術架構深度分析報告
## Canvas + Three.js / Cocos2d + HTMX 可行性研究

---

## 一、核心問題拆解

你的問題可以拆解為三個層面：

1. **渲染層**：用 Canvas / Three.js / Cocos2d 做真正的遊戲化界面
2. **交互層**：HTMX 能否與 Canvas 遊戲界面協同工作
3. **響應式**：整個系統能否在不同設備上自適應

---

## 二、渲染層技術選型對比

### 2.1 三種方案對比

| 維度 | HTML5 Canvas 2D | Three.js | Cocos2d (Creator) |
|------|----------------|----------|-------------------|
| **類型** | 2D 原生繪圖 API | 3D WebGL 庫 | 完整遊戲引擎 |
| **體積** | 0 KB (瀏覽器內建) | ~150 KB (gzip) | ~2-4 MB |
| **2D性能** | ⭐⭐⭐ 中等 | ⭐⭐ 較差（3D引擎做2D） | ⭐⭐⭐⭐⭐ 極佳 |
| **3D性能** | ❌ 不支援 | ⭐⭐⭐⭐⭐ 極佳 | ⭐⭐⭐⭐ 良好 |
| **像素風格支援** | ⭐⭐⭐⭐⭐ 完美 | ⭐⭐⭐ 需額外處理 | ⭐⭐⭐⭐⭐ 完美 |
| **拖放交互** | 需自行實現 | 需自行實現 | 內建完整支援 |
| **動畫系統** | 需自行實現 | 需自行實現 | 內建時間軸動畫 |
| **學習曲線** | 中等 | 陡峭 | 中等 |
| **社區生態** | 大 | 極大 | 中等（亞洲為主） |
| **維護成本** | 高（自造輪子） | 高（需封裝遊戲邏輯） | 低（引擎處理） |

### 2.2 針對 btai.work 的推薦

**結論：不推薦 Three.js 或 Cocos2d，推薦 Canvas 2D + React Flow 混合架構**

原因：

#### ❌ 為什麼不推薦 Three.js
- Three.js 是 **3D 渲染庫**，不是遊戲引擎。做 2D 像素風格 UI 是「殺雞用牛刀」
- 拖放工作流（n8n風格）在 3D 空間中實現複雜度極高
- 響應式處理需要手動計算 camera FOV、viewport 縮放citeweb_search:6#2
- 性能開銷大：即使是空場景也需要 WebGL context

#### ❌ 為什麼不推薦 Cocos2d
- Cocos2d 是**完整遊戲引擎**，學習成本高，與現代 Web 開發流程（React/Next.js）整合困難
- 體積大（2-4 MB），與你「超快載入」的目標衝突citeweb_search:6#0
- 主要面向原生遊戲（iOS/Android），HTML5 支援是次要的citeweb_search:6#3
- 與 HTMX 整合幾乎不可能（封閉的遊戲循環）

#### ✅ 推薦方案：Canvas 2D + React Flow 混合架構

```
┌─────────────────────────────────────────────┐
│              btai.work 頁面架構              │
├─────────────────────────────────────────────┤
│  導航欄 (HTML + Tailwind)                    │
│  Token餘額 | 用戶頭像 | 等級徽章              │
├─────────────────────────────────────────────┤
│                                             │
│  ┌───────────────────────────────────────┐   │
│  │      指揮台 (React Flow)              │   │
│  │  ┌─────┐    ┌─────┐    ┌─────┐     │   │
│  │  │Worker│───→│Worker│───→│Worker│     │   │
│  │  │ 卡片 │    │ 卡片 │    │ 卡片 │     │   │
│  │  └─────┘    └─────┘    └─────┘     │   │
│  │       (拖放連線，像素風格CSS)          │   │
│  └───────────────────────────────────────┘   │
│                                             │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  │
│  │ 屬性面板  │  │ 輸出預覽  │  │ Token計算│  │
│  │ (HTML)   │  │ (HTML)   │  │ (HTML)   │  │
│  └──────────┘  └──────────┘  └──────────┘  │
│                                             │
└─────────────────────────────────────────────┘
```

**Worker卡片內部使用 Canvas 2D 繪製像素動畫**：
- 每張 Worker 卡片是一個 `<canvas>` 元素
- 用 Canvas 2D API 繪製像素角色（8-bit 風格）
- 添加簡單幀動畫（idle、working、completed 狀態）
- 卡片之間的連線由 React Flow 處理

---

## 三、HTMX 與 Canvas 遊戲界面的整合分析

### 3.1 HTMX 的核心特性

HTMX 是一個 **14KB** 的超輕量庫，核心理念是「HTML over the wire」citeweb_search:7#0：
- 用 `hx-get`、`hx-post` 等屬性實現無刷新更新
- 服務器返回 HTML 片段，HTMX 自動替換 DOM
- **不適合**：複雜客戶端狀態管理、實時協作、高頻交互遊戲citeweb_search:7#1

### 3.2 HTMX + Canvas 的整合方案

**結論：可以整合，但需要明確分工**

| 層面 | HTMX 負責 | Canvas 負責 |
|------|----------|------------|
| **頁面導航** | ✅ 路由切換、頁面載入 | ❌ |
| **表單提交** | ✅ 登入、註冊、購買Token | ❌ |
| **數據面板** | ✅ Token餘額、用戶資料、Crew列表 | ❌ |
| **Worker卡片拖放** | ❌ | ✅ Canvas/React Flow 處理 |
| **連線動畫** | ❌ | ✅ Canvas 繪製粒子效果 |
| **執行進度** | ❌ | ✅ Canvas 繪製進度條動畫 |
| **像素角色動畫** | ❌ | ✅ Canvas 幀動畫 |

### 3.3 具體整合架構

```html
<!-- HTMX 負責的頁面結構 -->
<div id="app">
  <!-- 導航欄：HTMX 處理路由 -->
  <nav hx-boost="true">
    <a href="/dashboard">指揮台</a>
    <a href="/marketplace">樂團市場</a>
    <a href="/profile">個人中心</a>
  </nav>

  <!-- Token 餘額：HTMX 定時更新 -->
  <div id="token-balance" hx-get="/api/balance" hx-trigger="every 5s">
    💰 9,850 Token
  </div>

  <!-- 指揮台區域：React Flow + Canvas 處理 -->
  <div id="game-board">
    <!-- React Flow 節點編輯器 -->
    <ReactFlow>
      <!-- 每個 Worker 節點內部是 Canvas -->
      <WorkerNode>
        <canvas class="pixel-avatar" width="64" height="64"></canvas>
        <div class="worker-name">文案筆手</div>
      </WorkerNode>
    </ReactFlow>
  </div>

  <!-- 側邊面板：HTMX 動態載入 -->
  <aside id="side-panel" hx-get="/api/panel/worker/123" hx-trigger="click">
    <!-- Worker 屬性、Prompt 窗口等 -->
  </aside>
</div>
```

### 3.4 HTMX 的局限性（關鍵！）

HTMX **不適合**以下場景citeweb_search:7#0citeweb_search:7#1：

1. **高頻交互遊戲循環**：HTMX 每次交互都需要服務器往返（~200ms），遊戲需要 60fps 的本地響應
2. **複雜客戶端狀態**：遊戲板上的 Worker 位置、連線狀態、動畫狀態需要在客戶端管理
3. **實時協作**：多人同時編輯同一個 Crew 需要 WebSocket，HTMX 的 `hx-ws` 支援有限citeweb_search:7#1

**解決方案**：
- 遊戲板核心交互（拖放、連線、動畫）用 **React + Canvas** 處理
- 頁面級導航、表單、數據面板用 **HTMX** 處理
- 或者：完全用 **React** 處理所有客戶端邏輯，HTMX 只用於極簡頁面（如登入、註冊）

---

## 四、響應式設計方案

### 4.1 Canvas 響應式處理

Canvas 的響應式需要手動處理，不像 HTML/CSS 自動適應citeweb_search:6#9：

```javascript
// Canvas 響應式縮放核心邏輯
function resizeCanvas() {
  const container = document.getElementById('game-board');
  const canvas = document.getElementById('pixel-canvas');

  // 獲取容器實際尺寸
  const rect = container.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;

  // 設置 Canvas 實際像素尺寸（考慮 Retina 屏幕）
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;

  // CSS 尺寸保持相對單位
  canvas.style.width = rect.width + 'px';
  canvas.style.height = rect.height + 'px';

  // 縮放繪圖上下文
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // 重新繪製所有內容
  redrawAll();
}

window.addEventListener('resize', debounce(resizeCanvas, 100));
```

### 4.2 React Flow 響應式

React Flow 內建響應式支援：

```jsx
import { ReactFlow, Background, Controls } from '@xyflow/react';

function GameBoard() {
  return (
    <div style={{ width: '100%', height: '100vh' }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        fitView          // 自動適應視口
        minZoom={0.2}    // 最小縮放
        maxZoom={2}      // 最大縮放
        snapToGrid       // 對齊網格（像素風格）
        snapGrid={[16, 16]} // 16px 網格（像素對齊）
      >
        <Background gap={16} />  {/* 16px 像素網格背景 */}
        <Controls />
      </ReactFlow>
    </div>
  );
}
```

### 4.3 整體響應式斷點設計

| 斷點 | 設備 | 指揮台佈局 | Worker 卡片尺寸 | 側邊面板 |
|------|------|----------|----------------|---------|
| < 640px | 手機 | 全屏，隱藏側邊欄 | 48×48px | 底部抽屜 |
| 640-1024px | 平板 | 左側面板可折疊 | 64×64px | 左側滑出 |
| > 1024px | 桌面 | 三欄佈局 | 80×80px | 右側固定 |

---

## 五、最終推薦架構

### 5.1 推薦技術棧

```
┌─────────────────────────────────────────────────────────────┐
│                    btai.work 技術架構                        │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  前端框架層                                                  │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  Next.js 14 (App Router)                             │   │
│  │  - SSR/SSG 確保首屏極速載入                           │   │
│  │  - Edge Runtime 全球 CDN 部署                         │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  UI 組件層                                                   │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  Tailwind CSS + shadcn/ui                           │   │
│  │  - 像素風格設計系統                                   │   │
│  │  - 8-bit 字體 + 邊框效果                              │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  遊戲板核心層                                                │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  React Flow (@xyflow/react)                         │   │
│  │  - 拖放節點編輯器（n8n風格）                         │   │
│  │  - 內建響應式、縮放、網格對齊                         │   │
│  │                                                     │   │
│  │  Canvas 2D (每個 Worker 節點內部)                    │   │
│  │  - 像素角色繪製（8-bit 風格）                         │   │
│  │  - 幀動畫（idle/working/completed）                  │   │
│  │  - 粒子效果（連線動畫、執行進度）                      │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  狀態管理層                                                  │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  Zustand                                            │   │
│  │  - 輕量狀態管理（Token、等級、經驗值）                 │   │
│  │  - 遊戲化狀態持久化                                   │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  頁面交互層（可選 HTMX）                                    │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  HTMX (僅用於極簡頁面)                               │   │
│  │  - 登入/註冊頁面                                      │   │
│  │  - 表單提交（購買Token、聯繫我們）                     │   │
│  │  ⚠️ 不推薦用於遊戲板核心交互                           │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  後端 API 層                                                 │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  Next.js API Routes / tRPC                          │   │
│  │  - 類型安全 API                                       │   │
│  │  - Server Actions 處理表單                            │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  AI 調度層                                                   │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  OpenRouter + 自建 Worker 封裝                        │   │
│  │  - 多模型路由（成本/質量平衡）                         │   │
│  │  - Prompt 模板管理                                    │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
│  數據層                                                     │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  PostgreSQL (用戶/Crew/Worker數據)                   │   │
│  │  Redis (緩存/任務隊列/Token計數)                      │   │
│  │  Cloudflare R2 (文件存儲)                             │   │
│  └─────────────────────────────────────────────────────┘   │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### 5.2 為什麼不用 HTMX 做遊戲板？

| 場景 | HTMX | React + Canvas | 推薦 |
|------|------|---------------|------|
| 頁面導航 | ✅ 完美 | ❌ 過度 | HTMX |
| 表單提交 | ✅ 完美 | ❌ 過度 | HTMX |
| 數據面板更新 | ✅ 很好 | ⚠️ 可以 | HTMX |
| Worker 拖放 | ❌ 不可能 | ✅ 完美 | React |
| 連線繪製 | ❌ 不可能 | ✅ 完美 | React Flow |
| 像素動畫 | ❌ 不可能 | ✅ 完美 | Canvas |
| 實時進度 | ❌ 延遲高 | ✅ WebSocket | React |
| 複雜狀態管理 | ❌ 不支援 | ✅ Zustand | React |

**結論**：HTMX 適合「內容驅動」的頁面（登入、註冊、設置），不適合「交互驅動」的遊戲板。遊戲板必須用 React + Canvas 處理。

### 5.3 混合架構代碼示例

```tsx
// app/dashboard/page.tsx - Next.js App Router
import { GameBoard } from '@/components/game-board';
import { TokenBalance } from '@/components/token-balance';
import { Sidebar } from '@/components/sidebar';

export default function DashboardPage() {
  return (
    <div className="flex h-screen bg-pixel-dark">
      {/* 左側：HTMX 動態載入的側邊欄 */}
      <Sidebar 
        hx-get="/api/sidebar"
        hx-trigger="load"
      />

      {/* 中間：React + Canvas 遊戲板 */}
      <main className="flex-1 relative">
        <GameBoard /> {/* React Flow + Canvas Worker 卡片 */}
      </main>

      {/* 右側：Token 餘額（HTMX 定時更新）*/}
      <TokenBalance 
        hx-get="/api/balance"
        hx-trigger="every 5s"
      />
    </div>
  );
}
```

```tsx
// components/game-board.tsx - React Flow + Canvas
'use client';

import { useCallback, useRef, useEffect } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  useNodesState,
  useEdgesState,
  addEdge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { WorkerNode } from './worker-node';

const nodeTypes = {
  worker: WorkerNode,
};

export function GameBoard() {
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges);

  const onConnect = useCallback(
    (params) => setEdges((eds) => addEdge(params, eds)),
    [setEdges],
  );

  return (
    <div className="w-full h-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        nodeTypes={nodeTypes}
        fitView
        snapToGrid
        snapGrid={[16, 16]} // 像素對齊
        minZoom={0.2}
        maxZoom={2}
        className="bg-pixel-grid" // 自定義像素網格背景
      >
        <Background 
          gap={16} 
          className="bg-pixel-grid-pattern"
        />
        <Controls className="pixel-controls" />
      </ReactFlow>
    </div>
  );
}
```

```tsx
// components/worker-node.tsx - Canvas 像素角色
'use client';

import { useRef, useEffect, useState } from 'react';
import { Handle, Position } from '@xyflow/react';

interface WorkerNodeProps {
  data: {
    label: string;
    role: string;
    status: 'idle' | 'working' | 'completed';
  };
}

export function WorkerNode({ data }: WorkerNodeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [animationFrame, setAnimationFrame] = useState(0);

  // 像素角色繪製
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 設置像素化渲染（禁止平滑）
    ctx.imageSmoothingEnabled = false;

    // 繪製像素角色（8×8 或 16×16 像素圖）
    const drawPixelCharacter = (frame: number) => {
      ctx.clearRect(0, 0, 64, 64);

      // 根據角色類型繪製不同像素圖
      const pixelMap = getPixelMap(data.role, data.status, frame);

      pixelMap.forEach((row, y) => {
        row.forEach((pixel, x) => {
          if (pixel) {
            ctx.fillStyle = pixel.color;
            ctx.fillRect(x * 4, y * 4, 4, 4); // 4x 放大
          }
        });
      });
    };

    // 動畫循環
    let frame = 0;
    const animate = () => {
      drawPixelCharacter(frame);
      frame = (frame + 1) % 4; // 4幀循環
      setAnimationFrame(frame);
      requestAnimationFrame(animate);
    };

    const animId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animId);
  }, [data.role, data.status]);

  return (
    <div className="pixel-worker-card">
      {/* Canvas 像素角色 */}
      <canvas 
        ref={canvasRef}
        width={64}
        height={64}
        className="pixel-canvas"
        style={{ imageRendering: 'pixelated' }}
      />

      {/* Worker 名稱 */}
      <div className="pixel-font text-xs mt-1">{data.label}</div>

      {/* 狀態指示器 */}
      <div className={`status-dot ${data.status}`} />

      {/* 連接點 */}
      <Handle type="target" position={Position.Top} />
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}
```

---

## 六、性能優化策略

### 6.1 載入速度優化

| 策略 | 實現方式 | 預期效果 |
|------|---------|---------|
| **代碼分割** | Next.js dynamic import | 首屏 JS 減少 60% |
| **Canvas 離屏渲染** | OffscreenCanvas API | Worker 動畫不阻塞主線程 |
| **圖片懶加載** | Intersection Observer | 非可視區域不載入 |
| **Edge 部署** | Cloudflare/Vercel Edge | 全球 <50ms TTFB |
| **資源預加載** | `<link rel="preload">` | 關鍵資源優先載入 |

### 6.2 Canvas 性能優化

```javascript
// 1. 使用 requestAnimationFrame 而非 setInterval
// 2. 批量繪製操作
// 3. 使用離屏 Canvas 緩存靜態內容
// 4. 避免頻繁創建/銷毀 Canvas 上下文

// 離屏 Canvas 緩存示例
const offscreenCanvas = document.createElement('canvas');
offscreenCanvas.width = 64;
offscreenCanvas.height = 64;
const offCtx = offscreenCanvas.getContext('2d');

// 預繪製靜態內容（如背景、邊框）
function preRenderStatic() {
  offCtx.fillStyle = '#2d2d2d';
  offCtx.fillRect(0, 0, 64, 64);
  offCtx.strokeStyle = '#00ff00';
  offCtx.strokeRect(2, 2, 60, 60);
}

// 主 Canvas 只複製離屏 Canvas
function render() {
  ctx.drawImage(offscreenCanvas, x, y);
  // 只繪製動態部分（角色動畫）
  drawCharacterAnimation();
}
```

---

## 七、結論與建議

### 7.1 技術選型總結

| 問題 | 答案 |
|------|------|
| Canvas 做遊戲界面可行嗎？ | ✅ 可行，推薦 Canvas 2D（非 Three.js） |
| Three.js 適合嗎？ | ❌ 不適合，3D 庫做 2D 像素風格過度 |
| Cocos2d 適合嗎？ | ❌ 不適合，與現代 Web 開發流程衝突 |
| HTMX 能整合嗎？ | ⚠️ 部分可以，僅用於非遊戲頁面 |
| 響應式能做到嗎？ | ✅ 可以，需手動處理 Canvas 縮放 |
| 最終推薦架構？ | **Next.js + React Flow + Canvas 2D + Zustand** |

### 7.2 最終建議

1. **放棄 Three.js 和 Cocos2d**：對於 2D 像素風格的工作流編輯器，它們是過度工程
2. **遊戲板用 React + React Flow**：拖放、連線、縮放全部內建支援
3. **Worker 卡片內部用 Canvas 2D**：繪製像素角色動畫，體積小、性能好
4. **HTMX 只用於輔助頁面**：登入、註冊、表單提交等簡單交互
5. **核心狀態用 Zustand**：Token、等級、Crew 狀態等遊戲化數據
6. **部署用 Cloudflare/Vercel Edge**：確保全球極速載入

### 7.3 下一步行動

1. **技術 Spike（1週）**：用 React Flow + Canvas 2D 做一個可拖放的 Worker 卡片原型
2. **性能測試**：測試 50 個 Worker 節點同時渲染的幀率
3. **響應式測試**：在手機、平板、桌面測試遊戲板佈局
4. **HTMX 整合測試**：驗證 HTMX 頁面切換與 React 遊戲板的共存

---

*報告版本: v1.0 | 基於 2026年7月市場數據與技術研究*
