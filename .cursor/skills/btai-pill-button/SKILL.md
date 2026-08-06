---
name: btai-pill-button
description: >-
  Implements PillButton — capsule CTA using ref-credit gradient pill style
  for exploratory quick actions (Create Video, browse). Use for secondary CTAs.
---

# btai PillButton

## Visual spec

| Property | Value |
|----------|-------|
| Shape | `rounded-full` (capsule) |
| Background | `var(--color-cta)` → `#fe803e` |
| Text | white, `font-semibold text-sm` |
| Padding | `px-5 py-3` (20px × 12px) |
| Min touch | 44 × 44 px |

## When to use

| ✅ PillButton | ❌ Use PixelButton instead |
|---------------|---------------------------|
| "Create Video" | "開始製作" (confirm run) |
| "Explore crews" | "下載" (download) |
| Quick nav CTAs | "加值 Credits" (checkout) |
| Floating action prompts | Form submit / destructive confirm |

## Props API

```tsx
type PillButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  loading?: boolean;
  asChild?: boolean;
};
```

## Implementation

```tsx
import { cn } from "@/lib/utils";

export function PillButton({
  loading = false,
  disabled,
  className,
  children,
  ...props
}: PillButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <button
      type="button"
      disabled={isDisabled}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-2",
        "rounded-full px-5 py-3",
        "bg-[var(--color-cta)] text-sm font-semibold text-white",
        "transition-colors",
        "hover:bg-[var(--color-cta-hover)]",
        "active:scale-[0.98]",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]",
        className,
      )}
      {...props}
    >
      {loading && (
        <span className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
      )}
      {children}
    </button>
  );
}
```

## States

| State | Behavior |
|-------|----------|
| Default | `bg-cta`, white text |
| Hover | `bg-cta-hover` |
| Active | `scale-[0.98]` |
| Disabled | `opacity-50`, no pointer |
| Loading | Spinner + `disabled`, preserve label width |

## Reduced motion

```css
@media (prefers-reduced-motion: reduce) {
  .pill-button:active { transform: none; }
}
```

## i18n

Reserve **+30% width** for longer locales (DE future). Use i18n keys, not hardcoded English.

## File location

`apps/web/src/components/ui/PillButton.tsx`
