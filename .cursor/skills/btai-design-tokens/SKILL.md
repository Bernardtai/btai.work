---
name: btai-design-tokens
description: >-
  Applies btai.work design tokens from apps/web/src/styles/tokens.css and
  themes/showcase-tokens.css. Default theme is **showcase** (playful studio,
  purple gradients, soft rounded surfaces). Legacy pixel theme reserved via
  data-theme="pixel". Use when styling UI, theming, PWA theme-color, or
  fixing hardcoded hex.
---

# btai Design Tokens

## Source of truth

All visual values live in `apps/web/src/styles/tokens.css`. Components **must** use CSS variables or Tailwind classes mapped to tokens — never raw hex in JSX/TSX.

**Mockups:** `design/original-6da85cce157f506cfce20bf0abef0d7f.webp` (mobile), `design/original-8ec8b7f6161f0cf1328b6970c5e2179e.webp` (desktop).

## Theme system (2026-07)

- **Default:** `data-theme="showcase"` on `<html>` — playful studio (`--ref-*` tokens)
- **Mode:** `data-mode="dark"|"light"` — user preference via `ThemeProvider` (`hooks/useTheme.tsx`)
- **Legacy:** `data-theme="pixel"` — reserved for future switching (ice-blue pixel style)
- **Component CSS:** `styles/showcase-components.css` (`ref-*` classes)
- **Semantic aliases:** `--color-bg`, `--color-accent`, etc. map to `--ref-*` under showcase

## Theme breakpoint (showcase)

- **Dark mode (default):** `--ref-page: #0b0811`, purple accent `#8a55f5`
- **Light mode:** `--ref-page: #f5f2fa` via `data-mode="light"`
- Mode is **user-controlled**, not viewport-controlled (unlike old pixel theme)

## Full token table

### Colors (showcase default)

| Token | Maps to | Usage |
|-------|---------|-------|
| `--color-accent` | `--ref-purple` | Links, highlights, badges |
| `--color-accent-hover` | `--ref-purple-light` | Accent hover |
| `--color-cta` | `--ref-orange` | PillButton / action CTAs |
| `--color-cta-hover` | `--ref-yellow` | CTA hover |
| `--color-success` | `--ref-green` | Success states |
| `--color-warning` | `--ref-yellow` | Warnings |
| `--color-error` | `#f07178` | Errors |

### Typography

| Token | Value |
|-------|-------|
| `--font-display` | Noto Sans family (showcase) |
| `--font-body` | `"Noto Sans", "Noto Sans TC", "Noto Sans SC", system-ui, sans-serif` |

Use `ref-type-h1`, `ref-type-h2`, `ref-type-h3`, `ref-type-body`, `ref-type-muted` for showcase typography.

### Radii (showcase)

| Token | Value | Usage |
|-------|-------|-------|
| `--radius-sm` | `0.65rem` | Inputs, chips |
| `--radius-md` | `1rem` | Buttons |
| `--radius-lg` | `1.5rem` | Panels (`ref-panel`) |
| `--radius-full` | `9999px` | Pills |

### Shadows (showcase — soft, not pixel)

| Token | Value |
|-------|-------|
| `--shadow-pixel` | `var(--ref-card-shadow)` |
| `--shadow-pixel-sm` | `var(--ref-soft-shadow)` |

## Forbidden

| Rule | Reason |
|------|--------|
| `#6c63ff`, `#0f0f1a`, `#6ec8e8` in new UI | Legacy palettes |
| Hardcoded hex in components | Use `var(--color-*)` or `ref-*` classes |
| UI copy: "token", "model", "model ID" | User-facing term is **Credits** |

## PWA

- `theme-color`: `#0b0811` (dark), `#f5f2fa` (light) — see `index.html`
- Splash background matches `--ref-page`

## Checklist

- [ ] `ThemeProvider` wraps app in `main.tsx`
- [ ] `data-theme="showcase"` on `<html>`
- [ ] Components use `ref-*` classes or semantic `--color-*` tokens
- [ ] Focus ring: `outline: 3px solid var(--ref-purple-light)`
- [ ] `prefers-reduced-motion` respected
