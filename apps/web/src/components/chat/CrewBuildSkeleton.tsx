import { motion, useReducedMotion } from 'motion/react';
import { HighContrastCard } from '../cards/HighContrastCard';
import { ShowcaseSkeleton } from '../showcase/ShowcaseSkeleton';
import { t, type Locale } from '../../i18n';

export type CrewBuildSkeletonProps = {
  locale: Locale;
  /** Worker row count — defaults to 3. */
  stepCount?: number;
  className?: string;
};

const DEFAULT_STEP_COUNT = 3;

export function CrewBuildSkeleton({
  locale,
  stepCount = DEFAULT_STEP_COUNT,
  className = '',
}: CrewBuildSkeletonProps) {
  const reducedMotion = useReducedMotion();
  const staticSkeleton = Boolean(reducedMotion);
  const busyLabel = t(locale, 'chat.buildCrewSkeletonBusy');
  const rows = Array.from({ length: Math.max(1, stepCount) }, (_, index) => index);

  return (
    <motion.div
      className={`mt-3 min-h-[280px] sm:min-h-[320px] ${className}`.trim()}
      initial={reducedMotion ? undefined : { opacity: 0, y: 8 }}
      animate={reducedMotion ? undefined : { opacity: 1, y: 0 }}
      exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
      transition={reducedMotion ? undefined : { duration: 0.22, ease: 'easeOut' }}
      data-testid="crew-build-skeleton"
      aria-busy="true"
      aria-live="polite"
      aria-label={busyLabel}
    >
      <HighContrastCard padding="md" className="ref-crew-build-skeleton-card">
        <div className="space-y-4">
          <div className="space-y-2">
            <ShowcaseSkeleton className="h-4 w-40" static={staticSkeleton} />
            <ShowcaseSkeleton className="h-6 w-3/4 max-w-sm" static={staticSkeleton} />
            <ShowcaseSkeleton className="h-3 w-full max-w-md" static={staticSkeleton} />
          </div>

          <ol className="space-y-3" aria-hidden="true">
            {rows.map((index) => (
              <li
                key={index}
                className="ref-crew-build-skeleton-row flex gap-3 rounded-none border border-[var(--color-border)] p-3"
              >
                <ShowcaseSkeleton className="size-10 shrink-0" static={staticSkeleton} />
                <div className="min-w-0 flex-1 space-y-2">
                  <ShowcaseSkeleton className="h-4 w-32" static={staticSkeleton} />
                  <ShowcaseSkeleton className="h-3 w-full" static={staticSkeleton} />
                  <div className="flex flex-wrap gap-2 pt-1">
                    <ShowcaseSkeleton className="h-5 w-16" static={staticSkeleton} />
                    <ShowcaseSkeleton className="h-3 w-4" static={staticSkeleton} />
                    <ShowcaseSkeleton className="h-5 w-20" static={staticSkeleton} />
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </HighContrastCard>
      <p className="ref-type-muted mt-2 text-sm">{t(locale, 'chat.buildCrewBuilding')}</p>
    </motion.div>
  );
}
