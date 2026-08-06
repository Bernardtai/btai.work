---
name: btai-pixel-button
description: >-
  Implements PixelButton — now maps to showcase ref-* button classes
  (ref-white-button primary, ref-secondary-button, ref-dialog-ghost).
  Use for confirmatory actions (開始製作, 下載, 加值 Credits).
---

# btai PixelButton

## Visual spec

Square corners (`rounded-none`). Pixel offset shadow with **no blur**.

| Variant | Background | Border | Shadow | Text |
|---------|------------|--------|--------|------|
| `primary` | `#6ec8e8` accent | 2px strong | `3px 3px 0` | dark (`--color-text-inverse`) |
| `secondary` | `--color-bg-inset` | 2px default | `3px 3px 0` | `--color-text` |
| `ghost` | transparent | 2px default | none | `--color-text` |

## Active press (signature)

```css
.pixel-btn:active:not(:disabled) {
  transform: translate(1px, 1px);
  box-shadow: 1px 1px 0 var(--color-border); /* shadow shrinks */
}
```

## Props API

```tsx
type PixelButtonVariant = "primary" | "secondary" | "ghost";

type PixelButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: PixelButtonVariant;
  loading?: boolean;
};
```

## Implementation

```tsx
import { cn } from "@/lib/utils";

const variants = {
  primary: [
    "bg-[var(--color-accent)] text-[var(--color-text-inverse)]",
    "border-2 border-[var(--color-border-strong)]",
    "shadow-[3px_3px_0_var(--color-border)]",
    "hover:bg-[var(--color-accent-hover)]",
    "active:translate-x-px active:translate-y-px active:shadow-[1px_1px_0_var(--color-border)]",
  ],
  secondary: [
    "bg-[var(--color-bg-inset)] text-[var(--color-text)]",
    "border-2 border-[var(--color-border)]",
    "shadow-[3px_3px_0_var(--color-border)]",
    "active:translate-x-px active:translate-y-px active:shadow-[1px_1px_0_var(--color-border)]",
  ],
  ghost: [
    "bg-transparent text-[var(--color-text)]",
    "border-2 border-[var(--color-border)]",
    "shadow-none",
    "active:translate-x-px active:translate-y-px",
  ],
};

export function PixelButton({
  variant = "primary",
  loading,
  disabled,
  className,
  children,
  ...props
}: PixelButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-2",
        "rounded-none px-5 py-2.5 font-semibold text-sm",
        "transition-[transform,box-shadow] motion-reduce:transition-none",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]",
        variants[variant],
        className,
      )}
      {...props}
    >
      {loading && <span className="size-4 animate-spin border-2 border-current/30 border-t-current rounded-full" />}
      {children}
    </button>
  );
}
```

## When to use

| Action | Button |
|--------|--------|
| 開始製作 (start run) | `PixelButton` primary |
| 下載影片 | `PixelButton` primary |
| 加值 Credits (Stripe) | `PixelButton` primary |
| 重試 / 取消 | `secondary` or `ghost` |
| "Create Video" browse CTA | `PillButton` instead |

## Accessibility

- Min 44 × 44 px touch target
- `prefers-reduced-motion`: disable translate + shadow shrink animation
- Visible focus ring on keyboard nav

## File location

`apps/web/src/components/ui/PixelButton.tsx`
