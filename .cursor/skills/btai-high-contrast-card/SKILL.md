---
name: btai-high-contrast-card
description: >-
  Builds HighContrastCard — now wraps showcase ref-panel (soft rounded
  surfaces, gradient-friendly). Use for cards, panels, quote blocks in apps/web.
---

# btai HighContrastCard

## Signature look

Thick border + **4px 4px 0** pixel offset shadow (zero blur). **No border radius** on cards (`rounded-none`).

| Viewport | Border | Shadow |
|----------|--------|--------|
| Mobile (< lg) | 2px white (`border-2 border-white`) | `4px 4px 0` full |
| Desktop (lg+) | 1px gray (`border border-[var(--color-border)]`) | `2px 2px 0` lighter |

## Props API

```tsx
type HighContrastCardProps = {
  variant?: "elevated" | "muted" | "inset";
  padding?: "sm" | "md" | "lg";      // sm=12, md=16, lg=24
  shadow?: "pixel" | "pixel-sm" | "none";
  border?: "default" | "strong";
  interactive?: boolean;              // hover lift + focus ring
  children: React.ReactNode;
  className?: string;
};
```

### Variants

| Variant | Background | Use |
|---------|------------|-----|
| `elevated` | `var(--color-bg-elevated)` | Crew cards, quote blocks |
| `muted` | `var(--color-bg)` | Secondary panels |
| `inset` | `var(--color-bg-inset)` | Upload zones, inputs |

## Implementation

```tsx
import { cn } from "@/lib/utils";

const paddingMap = { sm: "p-3", md: "p-4", lg: "p-6" };
const shadowMap = {
  pixel: "shadow-[4px_4px_0_var(--color-border)] lg:shadow-[2px_2px_0_var(--color-border)]",
  "pixel-sm": "shadow-[3px_3px_0_var(--color-border)]",
  none: "shadow-none",
};

export function HighContrastCard({
  variant = "elevated",
  padding = "md",
  shadow = "pixel",
  border = "default",
  interactive = false,
  children,
  className,
}: HighContrastCardProps) {
  const bg = {
    elevated: "bg-[var(--color-bg-elevated)]",
    muted: "bg-[var(--color-bg)]",
    inset: "bg-[var(--color-bg-inset)]",
  }[variant];

  return (
    <div
      className={cn(
        "rounded-none",
        bg,
        paddingMap[padding],
        shadowMap[shadow],
        border === "strong"
          ? "border-2 border-[var(--color-border-strong)] lg:border"
          : "border-2 border-white lg:border lg:border-[var(--color-border)]",
        interactive && [
          "transition-transform motion-safe:transition-shadow",
          "hover:-translate-x-px hover:-translate-y-px",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]",
        ],
        className,
      )}
    >
      {children}
    </div>
  );
}
```

## CSS equivalent

```css
.high-contrast-card {
  border-radius: 0;
  background: var(--color-bg-elevated);
  border: 2px solid #fff;
  box-shadow: 4px 4px 0 var(--color-border);
  padding: var(--space-4);
}

@media (min-width: 1024px) {
  .high-contrast-card {
    border: 1px solid var(--color-border);
    box-shadow: 2px 2px 0 var(--color-border);
  }
}
```

## Accessibility

```css
@media (prefers-reduced-motion: reduce) {
  .high-contrast-card {
    transition: none;
  }
  .high-contrast-card--interactive:hover {
    transform: none;
  }
}
```

## When to use

- Crew catalog cards, quote cards on `/crews/:id/run`
- FeaturedCarousel slides
- **Not** for buttons — use `PixelButton` or `PillButton`

## File location

`apps/web/src/components/ui/HighContrastCard.tsx`
