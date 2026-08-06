# btai.work MVP 設計參考

> 原則：**簡單、可複製貼上、單頁查閱**。不用 Phaser；像素感用 CSS。  
> 對齊：6 個 MVP 頁面 + **mobile-first PWA** + **i18n（en／zh-TW／zh-CN）**

---

## 1. 視覺方向（一句話）

**「深夜工作室」**：深灰藍底 + 1px 像素邊框 + 單一冰藍強調色；像復古工具面板，不是遊戲 HUD。

**Signature 元素**：卡片與按鈕使用 `box-shadow` 模擬 4px 像素偏移（無圓角）。

---

## 2. Color Tokens

以 CSS variables 定義；Tailwind 可映射同一組值。

```css
:root {
  /* 背景 */
  --color-bg: #1a1f2e;           /* 主背景 */
  --color-bg-elevated: #242b3d;  /* 卡片、面板 */
  --color-bg-inset: #12151f;     /* 輸入框內凹 */

  /* 文字 */
  --color-text: #e8ecf4;         /* 主文字 */
  --color-text-muted: #8b95a8;   /* 次要、說明 */
  --color-text-inverse: #1a1f2e; /* 主按鈕上的字 */

  /* 強調（雪景／CTA） */
  --color-accent: #6ec8e8;       /* 連結、進行中、主按鈕 */
  --color-accent-hover: #8ed8f0;

  /* 語意 */
  --color-success: #6ee7a8;
  --color-warning: #f0c674;
  --color-error: #f07178;

  /* 邊框（像素感核心） */
  --color-border: #3d4663;
  --color-border-strong: #5a6a8a;
}
```

| Token | Hex | 用途 |
|-------|-----|------|
| `bg` | `#1a1f2e` | 頁面底 |
| `bg-elevated` | `#242b3d` | Card、Modal |
| `accent` | `#6ec8e8` | 主 CTA、進度條、連結 |
| `border` | `#3d4663` | 1px 實線邊框 |

**刻意不做**：漸層 hero、奶油色底、acid-green 暗色模板。

---

## 3. Typography

**最多 2 個字體家族。**

| 角色 | 字體 | 用途 |
|------|------|------|
| Display | `"Press Start 2P", monospace` | Logo、頁面標題、Credits 數字（小字慎用） |
| Body | `system-ui, "Noto Sans TC", "Noto Sans SC", sans-serif` | 內文、表單、說明（依 locale 切換 TC／SC） |

```css
@import url("https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap");

:root {
  --font-display: "Press Start 2P", monospace;
  --font-body: system-ui, "Noto Sans TC", "PingFang TC", sans-serif;

  --text-xs: 0.75rem;    /* 12px 說明 */
  --text-sm: 0.875rem;   /* 14px 次要 */
  --text-base: 1rem;     /* 16px 內文 */
  --text-lg: 1.125rem;   /* 18px 小標 */
  --text-xl: 1.25rem;    /* 20px 區塊標題 */
  /* Display 標題用 text-base～text-lg + font-display，避免過大 */
}
```

| 層級 | 樣式 |
|------|------|
| 頁面標題 | `font-display text-base tracking-wide` |
| 區塊標題 | `font-body font-semibold text-lg` |
| 內文 | `font-body text-base text-[var(--color-text)]` |
| 輔助 | `text-sm text-[var(--color-text-muted)]` |

---

## 4. Spacing Scale

4px 基數；與 Tailwind 預設對齊。

| Token | px | 用途 |
|-------|-----|------|
| `space-1` | 4 | 緊湊間距 |
| `space-2` | 8 | 元件內 padding |
| `space-3` | 12 | 表單欄位間 |
| `space-4` | 16 | 卡片內 padding |
| `space-6` | 24 | 區塊間 |
| `space-8` | 32 | 頁面邊距（mobile） |
| `space-12` | 48 | 頁面邊距（desktop） |

**版面**：`max-w-lg`（512px）表單／執行頁；`max-w-4xl` catalog；置中 `mx-auto px-4 md:px-8`。

**Mobile-first**：先設計 360px 寬；`md:` 以上放寬。底部固定 CTA 時預留 `safe-area-inset-bottom`（PWA 全螢幕）。

---

## 5. 核心元件（CSS 模式）

可選用 [shadcn/ui](https://ui.shadcn.com/) 作無障礙基底，再覆寫為像素風（`rounded-none`、自訂 border）。

### 5.1 Pixel Card

```css
.pixel-card {
  background: var(--color-bg-elevated);
  border: 2px solid var(--color-border-strong);
  box-shadow: 4px 4px 0 var(--color-border);
  padding: var(--space-4);
}
```

### 5.2 Pixel Button（主）

```css
.pixel-btn-primary {
  font-family: var(--font-body);
  font-weight: 600;
  background: var(--color-accent);
  color: var(--color-text-inverse);
  border: 2px solid var(--color-border-strong);
  box-shadow: 3px 3px 0 var(--color-border);
  padding: 10px 20px;
  cursor: pointer;
}
.pixel-btn-primary:hover { background: var(--color-accent-hover); }
.pixel-btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
```

### 5.3 Pixel Button（次）

```css
.pixel-btn-secondary {
  background: var(--color-bg-inset);
  color: var(--color-text);
  border: 2px solid var(--color-border);
  box-shadow: 3px 3px 0 var(--color-border);
  padding: 10px 20px;
}
```

### 5.4 進度條

```css
.pixel-progress {
  height: 12px;
  background: var(--color-bg-inset);
  border: 2px solid var(--color-border);
}
.pixel-progress-fill {
  height: 100%;
  background: var(--color-accent);
  transition: width 0.3s ease;
}
```

### 5.5 shadcn 對應（建議採用清單）

| shadcn 元件 | MVP 用途 |
|-------------|----------|
| `Button` | 覆寫 variant 為 pixel 樣式 |
| `Card` | Crew 卡、Quote 卡 |
| `Dialog` | 登入提示、餘額不足 |
| `Progress` | 任務進度 |
| `Badge` | Crew 標籤「官方」 |
| `Separator` | 區塊分隔 |
| `Toast` | 成功／錯誤回饋 |
| `Skeleton` | 輪詢載入中 |

**不必引入**：`Chart`、`Calendar`、`DataTable`（MVP 無需）。

---

## 6. 六頁元件對照

### 6.1 Landing `/`

| 區塊 | 元件 |
|------|------|
| Hero | Display 標題 + 一句價值主張 + 主 CTA「開始製作」 |
| 示範 | 靜態 before/after 圖（照片 → 雪景短片截圖） |
| 頁尾 | 連結：登入、價格說明（Credits） |

### 6.2 Google Login `/login` 或 Modal

| 區塊 | 元件 |
|------|------|
| 標題 | 「登入工作室」 |
| 主操作 | Google 登入按鈕（官方品牌指南） |
| 說明 | 試用 2 次、需 Google 帳戶 |

路由可為獨立頁或 Landing CTA 觸發 Dialog；session 成功後導向 `/crews`。

### 6.3 Crew Catalog `/crews`

| 區塊 | 元件 |
|------|------|
| 頁首 | 標題 + Wallet 餘額摘要（連結 `/wallet`） |
| 列表 | Pixel Card × 2；**雪景短片** + **結構化 PDF 工作室**（官方 Badge） |
| Crew Card | 縮圖、標題、簡述、Badge「官方」、預估 Credits、按鈕「製作」 |

### 6.4 Execute `/crews/:id/run`

| 區塊 | 元件 |
|------|------|
| 上傳 | 拖放區（1 張 JPG/PNG，max 10MB） |
| 預覽 | 上傳後縮圖 |
| Quote Card | 預計 Credits、最高預留、輸出 5 秒 MP4 |
| 確認 | 主按鈕「開始製作」；餘額不足 → Dialog 導向 Wallet |

### 6.5 Task Progress `/tasks/:id`

| 區塊 | 元件 |
|------|------|
| 狀態 | 文字狀態（佇列中／製作中／完成／失敗） |
| 進度 | Pixel Progress（不顯示假百分比；indeterminate 或 step 文案） |
| 完成 | `<video>` 預覽 + 下載按鈕 |
| 失敗 | 錯誤訊息 +「重試」連回 Execute |

輪詢間隔 2–3s；`prefers-reduced-motion` 時停用進度動畫。

### 6.6 Wallet `/wallet`

| 區塊 | 元件 |
|------|------|
| 餘額 | 可用 / 預留 Credits（Display 字體顯示數字） |
| Top-up | 單一方案「1M Credits — USD 12」+ Stripe Checkout 按鈕 |
| 記錄 | 簡易列表：日期、類型、Credits 變動 |

**MVP 無**：訂閱方案、發票設定。

---

## 7. PWA 與安裝體驗

| 項目 | 規範 |
|------|------|
| `theme-color` | `#1a1f2e`（`--color-bg`） |
| `apple-mobile-web-app-capable` | yes |
| Install banner | 非侵入式頂部條；iOS 用圖文「分享 → 加入主畫面」 |
| 圖示 | 192／512 PNG；像素風簡化 logo |
| 啟動畫面 | 與 `--color-bg` 一致，避免白閃 |

Tauri Desktop 共用同一套 tokens；視窗最小寬度建議 360px。

---

## 8. i18n UI 備註

- 語言切換：頁首 `LocaleSwitcher`（地球圖示 + 當前語言縮寫 EN／繁／简）
- 按鈕文案留 **+30% 英文長度** 緩衝（德語等未來擴展）
- Credits 數字用 `Intl.NumberFormat(locale)`；單位「Credits」走 i18n key `credits.unit`
- 錯誤訊息：API `code` → 前端 i18n mapping（`errors.INSUFFICIENT_CREDITS`）
- **禁止**在任何語言 UI 顯示 Token、model ID

---

## 9. 響應式與無障礙

| 規則 | 值 |
|------|-----|
| 最小觸控目標 | 44 × 44 px |
| 焦點環 | `outline: 2px solid var(--color-accent); outline-offset: 2px` |
| `prefers-reduced-motion` | 關閉 box-shadow 動畫、進度 transition |
| 對比 | 主文字 on `bg` ≥ 4.5:1 |

---

## 10. 文案語氣

- 按鈕用動詞：「開始製作」「加值 Credits」「下載影片」
- 錯誤說明原因與下一步：「Credits 不足，請加值後再試」
- 不顯示 provider 名稱、model ID、token

---

## 11. 檔案組織建議（前端）

```
apps/web/src/
├── styles/
│   └── tokens.css
├── locales/
│   ├── en/
│   ├── zh-TW/
│   └── zh-CN/
├── i18n/
│   └── config.ts
├── components/
│   ├── ui/
│   ├── PixelCard.tsx
│   ├── PixelButton.tsx
│   ├── CreditDisplay.tsx
│   └── LocaleSwitcher.tsx
└── pages/
```

Build 時 **不載入** Phaser、遊戲資產。
