import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react';
import { useReducedMotion } from 'motion/react';
import { HighContrastCard } from '../cards/HighContrastCard';
import { useLocale } from '../../hooks/useLocale';
import { formatCredits, t, type Locale } from '../../i18n';
import type { CreditsRangeDays, DailySpendPoint } from './creditsAnalytics';
import { cn } from '../../lib/utils';

type CreditsUsageChartProps = {
  series: DailySpendPoint[];
  rangeDays: CreditsRangeDays;
  onRangeChange: (days: CreditsRangeDays) => void;
  empty?: boolean;
};

function formatDayLabel(day: string, locale: Locale): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
  });
}

export function CreditsUsageChart({
  series,
  rangeDays,
  onRangeChange,
  empty = false,
}: CreditsUsageChartProps) {
  const locale = useLocale();
  const reducedMotion = useReducedMotion();
  const titleId = useId();
  const liveId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(320);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const height = 200;
  const pad = { top: 16, right: 12, bottom: 28, left: 12 };

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next && next > 0) setWidth(next);
    });
    observer.observe(el);
    setWidth(el.clientWidth || 320);
    return () => observer.disconnect();
  }, []);

  const maxSpent = useMemo(
    () => Math.max(1, ...series.map((point) => point.spent)),
    [series],
  );

  const points = useMemo(() => {
    const innerW = Math.max(1, width - pad.left - pad.right);
    const innerH = Math.max(1, height - pad.top - pad.bottom);
    return series.map((point, index) => {
      const x =
        series.length === 1
          ? pad.left + innerW / 2
          : pad.left + (index / (series.length - 1)) * innerW;
      const y = pad.top + innerH - (point.spent / maxSpent) * innerH;
      return { ...point, x, y, index };
    });
  }, [height, maxSpent, pad.bottom, pad.left, pad.right, pad.top, series, width]);

  const areaPath = useMemo(() => {
    if (points.length === 0) return '';
    const baseline = height - pad.bottom;
    const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
    const first = points[0];
    const last = points[points.length - 1];
    return `${line} L ${last.x} ${baseline} L ${first.x} ${baseline} Z`;
  }, [height, pad.bottom, points]);

  const strokePath = useMemo(() => {
    if (points.length === 0) return '';
    return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  }, [points]);

  const active = activeIndex != null ? points[activeIndex] : null;

  const announce = active
    ? `${formatDayLabel(active.day, locale)}: ${formatCredits(locale, active.spent)} ${t(locale, 'credits.unit')}`
    : '';

  const pickIndexFromClientX = useCallback(
    (clientX: number) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect || points.length === 0) return null;
      const x = clientX - rect.left;
      let best = 0;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const point of points) {
        const dist = Math.abs(point.x - x);
        if (dist < bestDist) {
          bestDist = dist;
          best = point.index;
        }
      }
      return best;
    },
    [points],
  );

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === 'touch') return;
    const index = pickIndexFromClientX(event.clientX);
    if (index != null) setActiveIndex(index);
  };

  const onPointerLeave = () => {
    setActiveIndex(null);
  };

  const onPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
    const index = pickIndexFromClientX(event.clientX);
    if (index == null) return;
    setActiveIndex((current) => (current === index ? null : index));
  };

  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (points.length === 0) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      setActiveIndex((current) => {
        if (current == null) return 0;
        return Math.min(points.length - 1, current + 1);
      });
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setActiveIndex((current) => {
        if (current == null) return points.length - 1;
        return Math.max(0, current - 1);
      });
    }
    if (event.key === 'Escape') {
      setActiveIndex(null);
    }
  };

  return (
    <HighContrastCard padding="lg" className="app-credits-chart" aria-labelledby={titleId}>
      <div className="app-credits-chart-head">
        <div className="app-credits-chart-title-block">
          <p className="ref-eyebrow">{t(locale, 'profile.credits.chartEyebrow')}</p>
          <h2 id={titleId} className="ref-type-h3 mt-1 app-credits-chart-title">
            <span>{t(locale, 'profile.credits.chartTitle')}</span>
            {active ? (
              <span className="app-credits-chart-title-value">
                <span className="app-credits-chart-title-sep" aria-hidden>
                  ·
                </span>
                <span className="app-credits-chart-title-day">{formatDayLabel(active.day, locale)}</span>
                <span className="app-credits-chart-title-sep" aria-hidden>
                  ·
                </span>
                <span>
                  {formatCredits(locale, active.spent)} {t(locale, 'credits.unit')}
                </span>
              </span>
            ) : null}
          </h2>
        </div>
        <div className="app-credits-range" role="group" aria-label={t(locale, 'profile.credits.rangeLabel')}>
          {([7, 30] as const).map((days) => (
            <button
              key={days}
              type="button"
              className={cn(
                'app-credits-range-btn',
                rangeDays === days && 'app-credits-range-btn-active',
              )}
              aria-pressed={rangeDays === days}
              onClick={() => onRangeChange(days)}
            >
              {t(locale, 'profile.credits.rangeDays').replace('{days}', String(days))}
            </button>
          ))}
        </div>
      </div>

      {empty ? (
        <p className="ref-type-muted mt-6">{t(locale, 'profile.credits.chartEmpty')}</p>
      ) : (
        <div className="app-credits-chart-body">
          <svg
            ref={svgRef}
            className="app-credits-chart-svg"
            viewBox={`0 0 ${width} ${height}`}
            width="100%"
            height={height}
            role="img"
            tabIndex={0}
            aria-label={t(locale, 'profile.credits.chartAria')}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
            onPointerUp={onPointerUp}
            onKeyDown={onKeyDown}
          >
            <defs>
              <linearGradient id="credits-area-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.35" />
                <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path
              d={areaPath}
              fill="url(#credits-area-fill)"
              className={cn(!reducedMotion && 'app-credits-chart-area-animate')}
            />
            <path
              d={strokePath}
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {active ? (
              <>
                <line
                  x1={active.x}
                  x2={active.x}
                  y1={pad.top}
                  y2={height - pad.bottom}
                  stroke="var(--color-border-strong)"
                  strokeDasharray="4 4"
                />
                <circle
                  cx={active.x}
                  cy={active.y}
                  r="5"
                  fill="var(--color-bg-elevated)"
                  stroke="var(--color-accent)"
                  strokeWidth="2.5"
                />
              </>
            ) : null}
          </svg>

          <div id={liveId} className="app-credits-sr-only" aria-live="polite">
            {announce}
          </div>
        </div>
      )}
    </HighContrastCard>
  );
}
