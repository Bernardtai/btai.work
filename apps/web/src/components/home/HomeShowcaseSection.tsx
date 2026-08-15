import { useEffect, useState } from 'react';
import { CrewCard } from '../crew/CrewCard';
import { SectionHeader } from '../patterns/SectionHeader';
import { ShowcaseSkeleton } from '../showcase/ShowcaseSkeleton';
import { useBootstrap } from '../../hooks/useBootstrap';
import { useLocale } from '../../hooks/useLocale';
import { resolveCatalogCrews } from '../../lib/catalogCrews';
import { formatCrewCreditsEstimate, resolveCrewTitle } from '../../lib/crewDisplay';
import { resolveMarketsCardSlides } from '../../lib/marketsCardMedia';
import {
  isScaffoldPreview,
  resolveCrewDescription,
  resolveCrewMarketStatus,
  type MarketsCrew,
} from '../../lib/marketsCrews';
import { APP_MARKETS_PATH } from '../../lib/routes';
import { t } from '../../i18n';

function toMarketsCrew(crew: MarketsCrew): MarketsCrew {
  return {
    ...crew,
    official: crew.official ?? crew.id.startsWith('official.'),
  };
}

/**
 * Desktop-only Markets showcase on Home (third snap section).
 * Responsive grid, max 6 cards per row; poster/sample slides for thumbnails.
 */
export function HomeShowcaseSection({ limit = 12 }: { limit?: number }) {
  const locale = useLocale();
  const { snapshot, loading: bootstrapLoading, refresh } = useBootstrap();
  const [crews, setCrews] = useState<MarketsCrew[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (bootstrapLoading) return;

    let cancelled = false;
    setLoading(true);
    void resolveCatalogCrews({
      bootstrap: snapshot,
      executableOnly: true,
      rebootstrap: () => refresh({ soft: true }),
    })
      .then((result) => {
        if (cancelled) return;
        setCrews(result.crews.map((crew) => toMarketsCrew(crew as MarketsCrew)));
      })
      .catch(() => {
        if (cancelled) return;
        setCrews([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: avoid flicker on credit refresh
  }, [bootstrapLoading, snapshot?.catalog_version]);

  const featured = crews.slice(0, limit);

  if (loading || bootstrapLoading) {
    return (
      <section className="home-showcase" data-testid="home-showcase" aria-busy="true">
        <ShowcaseSkeleton className="mb-4 h-6 w-32" />
        <div className="home-showcase-grid">
          <ShowcaseSkeleton className="h-40 w-full" />
          <ShowcaseSkeleton className="h-40 w-full" />
          <ShowcaseSkeleton className="h-40 w-full" />
          <ShowcaseSkeleton className="h-40 w-full" />
          <ShowcaseSkeleton className="h-40 w-full" />
          <ShowcaseSkeleton className="h-40 w-full" />
        </div>
      </section>
    );
  }

  if (featured.length === 0) return null;

  return (
    <section className="home-showcase" data-testid="home-showcase">
      <SectionHeader
        title={t(locale, 'home.showcase')}
        action={{ label: t(locale, 'home.showcaseSeeAll'), href: APP_MARKETS_PATH }}
      />
      <div className="home-showcase-grid">
        {featured.map((crew) => {
          const title = resolveCrewTitle(locale, crew);
          const slides = resolveMarketsCardSlides(locale, crew);
          const scaffold =
            slides.length === 0 ||
            (isScaffoldPreview(crew.poster) &&
              !(crew.samples ?? []).some((s) => s.kind !== 'document' && !isScaffoldPreview(s)));
          return (
            <CrewCard
              key={crew.id}
              crewId={crew.id}
              title={title}
              description={resolveCrewDescription(locale, crew, crew.title_en ?? '')}
              creditsEstimate={crew.estimated_credits_min}
              official={crew.official ?? true}
              executable={crew.executable}
              slides={slides}
              scaffoldPoster={scaffold}
              marketStatus={resolveCrewMarketStatus(crew)}
            />
          );
        })}
      </div>
      {featured.some((c) => resolveMarketsCardSlides(locale, c).length === 0) ? (
        <p className="mt-4 text-xs text-[var(--color-text-muted)]" role="note">
          {t(locale, 'crews.scaffoldNote')}
          {' · '}
          {formatCrewCreditsEstimate(
            locale,
            undefined,
            t(locale, 'credits.unit'),
            t(locale, 'crews.creditsPending'),
          )}
        </p>
      ) : null}
    </section>
  );
}
