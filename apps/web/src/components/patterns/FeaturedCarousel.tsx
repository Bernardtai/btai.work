import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { HighContrastCard } from '../cards/HighContrastCard';

const GAP_PX = 16;

export type SlidesPerViewConfig = {
  default?: number;
  md?: number;
  lg?: number;
};

export type FeaturedCarouselProps = {
  items: ReactNode[];
  /** When true, slides are rendered as-is (e.g. ImageCard already includes HighContrastCard). */
  bare?: boolean;
  /** Responsive visible slide count. Defaults to 1 / 2 (md) / 3 (lg). */
  slidesPerView?: number | SlidesPerViewConfig;
};

const DEFAULT_SLIDES_PER_VIEW: SlidesPerViewConfig = { default: 1, md: 2, lg: 3 };

function resolveVisibleCount(width: number, config: SlidesPerViewConfig): number {
  if (width >= 1024) return config.lg ?? config.md ?? config.default ?? 1;
  if (width >= 768) return config.md ?? config.default ?? 1;
  return config.default ?? 1;
}

function normalizeConfig(slidesPerView?: number | SlidesPerViewConfig): SlidesPerViewConfig {
  if (typeof slidesPerView === 'number') {
    return { default: slidesPerView, md: slidesPerView, lg: slidesPerView };
  }
  return { ...DEFAULT_SLIDES_PER_VIEW, ...slidesPerView };
}

export function FeaturedCarousel({ items, bare = false, slidesPerView }: FeaturedCarouselProps) {
  const [active, setActive] = useState(0);
  const [visibleCount, setVisibleCount] = useState(1);
  const [slideWidth, setSlideWidth] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const config = useMemo(() => normalizeConfig(slidesPerView), [slidesPerView]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const update = () => {
      const containerWidth = element.offsetWidth;
      const visible = resolveVisibleCount(containerWidth, config);
      setVisibleCount(visible);
      setSlideWidth((containerWidth - (visible - 1) * GAP_PX) / visible);
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [config]);

  const pageCount = Math.max(1, items.length - visibleCount + 1);

  const scrollToPage = useCallback(
    (pageIndex: number) => {
      const element = ref.current;
      if (!element || slideWidth <= 0) return;
      const stride = slideWidth + GAP_PX;
      element.scrollTo({ left: stride * pageIndex, behavior: 'smooth' });
      setActive(pageIndex);
    },
    [slideWidth],
  );

  if (items.length === 0) {
    return null;
  }

  return (
    <section className="featured-carousel mb-8 min-w-0">
      <div
        ref={ref}
        className="featured-carousel-track flex snap-x snap-mandatory gap-4 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onScroll={(event) => {
          const element = event.currentTarget;
          if (slideWidth <= 0) return;
          const stride = slideWidth + GAP_PX;
          const index = Math.round(element.scrollLeft / stride);
          const maxIndex = Math.max(0, items.length - visibleCount);
          setActive(Math.min(Math.max(0, index), maxIndex));
        }}
      >
        {items.map((item, index) => (
          <div
            key={index}
            className="shrink-0 snap-start"
            style={slideWidth > 0 ? { width: slideWidth } : undefined}
          >
            {bare ? item : <HighContrastCard interactive>{item}</HighContrastCard>}
          </div>
        ))}
      </div>
      {pageCount > 1 ? (
        <div className="mt-3 flex justify-center gap-2">
          {Array.from({ length: pageCount }, (_, index) => (
            <button
              key={index}
              type="button"
              aria-label={`Slide ${index + 1}`}
              aria-current={index === active ? 'true' : undefined}
              onClick={() => scrollToPage(index)}
              className={cn(
                'size-2 rounded-full transition-colors motion-reduce:transition-none',
                index === active ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-border)]',
              )}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
