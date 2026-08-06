import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import type { MarketsCardSlide } from '../../lib/marketsCardMedia';
import { cn } from '../../lib/utils';

export type CrewCardMediaCarouselProps = {
  slides: MarketsCardSlide[];
  scaffoldPoster?: boolean;
  title: string;
  className?: string;
};

/**
 * Horizontal sample strip for Markets cards.
 * CSS scroll-snap + native overflow; keyboard prev/next when >1 slide.
 */
export function CrewCardMediaCarousel({
  slides,
  scaffoldPoster = false,
  title,
  className,
}: CrewCardMediaCarouselProps) {
  const locale = useLocale();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const multi = slides.length > 1;

  const scrollToIndex = useCallback((index: number, behavior: ScrollBehavior = 'smooth') => {
    const el = scrollerRef.current;
    if (!el || slides.length === 0) return;
    const clamped = Math.max(0, Math.min(index, slides.length - 1));
    const child = el.children[clamped] as HTMLElement | undefined;
    if (!child) return;
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({
      left: child.offsetLeft,
      behavior: reduce ? 'auto' : behavior,
    });
    setActive(clamped);
  }, [slides.length]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !multi) return;
    const onScroll = () => {
      const width = el.clientWidth || 1;
      const idx = Math.round(el.scrollLeft / width);
      setActive(Math.max(0, Math.min(idx, slides.length - 1)));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [multi, slides.length]);

  if (slides.length === 0) {
    return (
      <div
        className={cn(
          'flex aspect-video w-full flex-col items-center justify-center gap-1 bg-[var(--gradient-featured)] px-4 text-center',
          'text-xs text-[var(--color-text-muted)]',
          className,
        )}
        aria-hidden={!scaffoldPoster}
      >
        <span className="font-semibold text-[var(--color-text)]">{title}</span>
        {scaffoldPoster ? (
          <span className="text-[10px] text-[var(--color-text-muted)]">
            {t(locale, 'crews.scaffoldNote')}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn('relative aspect-video w-full overflow-hidden', className)}>
      <div
        ref={scrollerRef}
        className={cn(
          'flex h-full w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden',
          '[-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          multi ? 'touch-pan-x' : 'overflow-x-hidden',
        )}
        tabIndex={multi ? 0 : undefined}
        role={multi ? 'region' : undefined}
        aria-roledescription={multi ? t(locale, 'crews.sampleCarouselRole') : undefined}
        aria-label={multi ? t(locale, 'crews.sampleCarouselLabel') : undefined}
        onKeyDown={
          multi
            ? (event) => {
                if (event.key === 'ArrowRight') {
                  event.preventDefault();
                  scrollToIndex(active + 1);
                } else if (event.key === 'ArrowLeft') {
                  event.preventDefault();
                  scrollToIndex(active - 1);
                }
              }
            : undefined
        }
      >
        {slides.map((slide) => (
          <div key={slide.id} className="h-full w-full shrink-0 snap-center snap-always">
            <img
              src={slide.url}
              alt={scaffoldPoster ? '' : slide.alt}
              draggable={false}
              className="h-full w-full object-cover select-none"
            />
          </div>
        ))}
      </div>

      {multi ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center gap-1.5">
          {slides.map((slide, index) => (
            <button
              key={slide.id}
              type="button"
              className={cn(
                'pointer-events-auto size-2 rounded-full transition-colors motion-reduce:transition-none',
                index === active ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-border)]',
              )}
              aria-label={t(locale, 'crews.sampleSlide').replace('{n}', String(index + 1))}
              aria-current={index === active ? 'true' : undefined}
              onClick={(event) => {
                event.stopPropagation();
                scrollToIndex(index);
              }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
