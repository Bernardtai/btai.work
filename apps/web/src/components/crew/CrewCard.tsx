import { Link } from 'react-router-dom';
import { t } from '../../i18n';
import { useLocale } from '../../hooks/useLocale';
import { HighContrastCard } from '../cards/HighContrastCard';
import { Badge } from '../ui/Badge';
import { formatCrewCreditsEstimate } from '../../lib/crewDisplay';
import type { MarketsCardSlide } from '../../lib/marketsCardMedia';
import { APP_MARKETS_PATH, crewPath } from '../../lib/routes';
import { CrewCardMediaCarousel } from './CrewCardMediaCarousel';

export type CrewCardProps = {
  /** @deprecated Prefer `slides` for Markets multi-sample cards. */
  thumbnail?: string;
  slides?: MarketsCardSlide[];
  title: string;
  description: string;
  creditsEstimate?: number;
  official?: boolean;
  crewId: string;
  executable?: boolean;
  inputOutput?: string;
  durationLabel?: string;
  scaffoldPoster?: boolean;
  /** live_executable | sample_verified | blocked */
  marketStatus?: 'live_executable' | 'sample_verified' | 'blocked';
};

export function CrewCard({
  thumbnail,
  slides,
  title,
  description,
  creditsEstimate,
  official,
  crewId,
  executable = true,
  inputOutput,
  durationLabel,
  scaffoldPoster = true,
  marketStatus,
}: CrewCardProps) {
  const locale = useLocale();
  const creditsLabel = formatCrewCreditsEstimate(
    locale,
    creditsEstimate,
    t(locale, 'credits.unit'),
    t(locale, 'crews.creditsPending'),
  );
  const statusLabel =
    marketStatus === 'live_executable'
      ? t(locale, 'crews.statusLive')
      : marketStatus === 'sample_verified'
        ? t(locale, 'crews.statusSample')
        : marketStatus === 'blocked'
          ? t(locale, 'crews.statusBlocked')
          : null;

  const resolvedSlides: MarketsCardSlide[] =
    slides && slides.length > 0
      ? slides
      : thumbnail
        ? [{ id: `${crewId}-thumb`, url: thumbnail, alt: title, kind: 'image' }]
        : [];

  return (
    <HighContrastCard
      variant="elevated"
      interactive
      padding="none"
      className="relative flex flex-col overflow-hidden"
    >
      <CrewCardMediaCarousel
        slides={resolvedSlides}
        scaffoldPoster={scaffoldPoster}
        title={title}
        className={resolvedSlides.length > 1 ? 'relative z-20' : undefined}
      />
      <div className="flex flex-wrap gap-2 px-4 pt-3">
        <span className="ref-chip ref-chip-yellow" aria-label={t(locale, 'crews.creditsApprox')}>
          <span className="ref-chip-title">
            {t(locale, 'crews.creditsApprox')}: {creditsLabel}
          </span>
        </span>
        {durationLabel ? (
          <span className="ref-chip ref-chip-blue" aria-label={t(locale, 'crews.durationApprox')}>
            <span className="ref-chip-title">
              {t(locale, 'crews.durationApprox')}: {durationLabel}
            </span>
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col p-4 pt-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {executable ? (
            <h3 className="font-semibold text-[var(--color-text)]">
              <Link
                to={crewPath(crewId)}
                state={{ from: APP_MARKETS_PATH }}
                className="text-inherit no-underline after:absolute after:inset-0 after:z-10 after:content-[''] hover:text-[var(--color-accent)] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-[-2px] focus-visible:after:outline-[var(--color-accent)]"
              >
                {title}
              </Link>
            </h3>
          ) : (
            <h3 className="font-semibold text-[var(--color-text)]">{title}</h3>
          )}
          {official ? <Badge variant="accent">{t(locale, 'crew.official')}</Badge> : null}
          {statusLabel ? (
            <Badge variant={marketStatus === 'live_executable' ? 'accent' : 'muted'}>
              {statusLabel}
            </Badge>
          ) : null}
        </div>
        <p className="mb-3 flex-1 text-sm text-[var(--color-text-muted)]">{description}</p>
        {inputOutput ? (
          <p className="mb-1 font-display text-xs text-[var(--color-accent)]">
            <span className="sr-only">{t(locale, 'crews.inputOutput')}: </span>
            {inputOutput}
          </p>
        ) : null}
        {!executable ? (
          <p className="text-sm text-[var(--color-text-muted)]">{t(locale, 'crew.comingSoon')}</p>
        ) : null}
      </div>
    </HighContrastCard>
  );
}
