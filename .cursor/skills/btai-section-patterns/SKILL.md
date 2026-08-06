---
name: btai-section-patterns
description: >-
  Composes btai.work page sections — SectionHeader, FeaturedCarousel,
  ContentGrid, and CrewCard. Use when building catalog, home feeds, crew
  listings, or any scrollable content section in apps/web pages.
---

# btai Section Patterns

Composable section primitives for catalog and feed pages. All cards use `HighContrastCard`; CTAs follow button skill rules.

## SectionHeader

Title + optional trailing action.

```tsx
type SectionHeaderProps = {
  title: string;
  action?: { label: string; href: string }; // e.g. "See all"
};

export function SectionHeader({ title, action }: SectionHeaderProps) {
  return (
    <div className="mb-4 flex items-center justify-between">
      <h2 className="text-lg font-semibold text-[var(--color-text)]">{title}</h2>
      {action && (
        <a
          href={action.href}
          className="text-sm text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]"
        >
          {action.label}
        </a>
      )}
    </div>
  );
}
```

| Element | Classes |
|---------|---------|
| Title | `text-lg font-semibold` |
| Action | `text-sm text-[var(--color-accent)]` |

i18n keys: `section.seeAll`, page-specific titles.

## FeaturedCarousel

Horizontal snap scroll with `HighContrastCard` slides and dot indicators.

```tsx
export function FeaturedCarousel({ items }: { items: React.ReactNode[] }) {
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  return (
    <section>
      <div
        ref={ref}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onScroll={(e) => {
          const el = e.currentTarget;
          const idx = Math.round(el.scrollLeft / (el.offsetWidth * 0.85));
          setActive(idx);
        }}
      >
        {items.map((item, i) => (
          <div key={i} className="w-[85%] shrink-0 snap-center sm:w-[70%]">
            <HighContrastCard interactive>{item}</HighContrastCard>
          </div>
        ))}
      </div>
      <div className="mt-3 flex justify-center gap-2">
        {items.map((_, i) => (
          <button
            key={i}
            aria-label={`Slide ${i + 1}`}
            className={cn(
              "size-2 rounded-full transition-colors",
              i === active ? "bg-[var(--color-accent)]" : "bg-[var(--color-border)]",
            )}
          />
        ))}
      </div>
    </section>
  );
}
```

- `snap-x snap-mandatory` on container
- Each slide: `shrink-0 snap-center`
- Dots: accent = active, border token = inactive

## ContentGrid

Responsive card grid for lists.

```tsx
export function ContentGrid({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {children}
    </div>
  );
}
```

| Breakpoint | Columns |
|------------|---------|
| default | 1 |
| `sm` (640px) | 2 |
| `lg` (1024px) | 3 |
| `xl` (1280px) | 4 |

Gap: `gap-4` (16px). Pair with `SectionHeader` above.

## CrewCard

Extends base content card pattern with Badge, Credits estimate, and CTA.

```tsx
type CrewCardProps = {
  thumbnail: string;
  title: string;
  description: string;
  creditsEstimate: number;
  official?: boolean;
  crewId: string;
};

export function CrewCard({ thumbnail, title, description, creditsEstimate, official, crewId }: CrewCardProps) {
  const { t, locale } = useTranslation();
  const formatted = new Intl.NumberFormat(locale).format(creditsEstimate);

  return (
    <HighContrastCard variant="elevated" interactive className="flex flex-col">
      <img src={thumbnail} alt="" className="mb-3 aspect-video w-full object-cover" />
      <div className="mb-2 flex items-center gap-2">
        <h3 className="font-semibold">{title}</h3>
        {official && <Badge variant="accent">{t("crew.official")}</Badge>}
      </div>
      <p className="mb-4 flex-1 text-sm text-[var(--color-text-muted)]">{description}</p>
      <p className="mb-3 font-display text-xs text-[var(--color-text-muted)]">
        ~{formatted} {t("credits.unit")}
      </p>
      <PixelButton asChild className="w-full">
        <Link to={`/crews/${crewId}/run`}>{t("crew.make")}</Link>
      </PixelButton>
    </HighContrastCard>
  );
}
```

| Element | Component / style |
|---------|-------------------|
| Container | `HighContrastCard` elevated |
| Official tag | `Badge` with accent variant |
| Credits | `Intl.NumberFormat` + i18n unit; prefix `~` for estimate |
| CTA "製作" | `PixelButton` → `/crews/:id/run` |

## Page composition example

```tsx
export function CrewsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <SectionHeader title={t("crews.featured")} />
      <FeaturedCarousel items={featuredCrews.map((c) => <CrewCard key={c.id} {...c} />)} />

      <SectionHeader title={t("crews.all")} action={{ label: t("section.seeAll"), href: "/crews" }} />
      <ContentGrid>
        {crews.map((c) => <CrewCard key={c.id} {...c} />)}
      </ContentGrid>
    </div>
  );
}
```

## File structure

```
apps/web/src/components/
├── sections/
│   ├── SectionHeader.tsx
│   ├── FeaturedCarousel.tsx
│   └── ContentGrid.tsx
└── crew/
    └── CrewCard.tsx
```
