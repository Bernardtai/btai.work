import { useEffect, useState } from 'react';
import { CrewCard } from '../components/crew/CrewCard';
import { HighContrastCard } from '../components/cards/HighContrastCard';
import { ContentGrid } from '../components/patterns/ContentGrid';
import { SectionHeader } from '../components/patterns/SectionHeader';
import { ShowcaseSkeleton } from '../components/showcase/ShowcaseSkeleton';
import { useBootstrap } from '../hooks/useBootstrap';
import { useLocale } from '../hooks/useLocale';
import { resolveCatalogCrews } from '../lib/catalogCrews';
import { formatCrewCreditsEstimate, resolveCrewTitle } from '../lib/crewDisplay';
import { resolveMarketsCardSlides } from '../lib/marketsCardMedia';
import {
  filterExecutableOfficialCrews,
  formatIoLabel,
  isScaffoldPreview,
  pickLocalized,
  resolveCrewDescription,
  resolveCrewMarketStatus,
  type MarketsCrew,
} from '../lib/marketsCrews';
import { t } from '../i18n';

function toMarketsCrew(crew: MarketsCrew): MarketsCrew {
  return {
    ...crew,
    official: crew.official ?? crew.id.startsWith('official.'),
  };
}

/** Presentational Markets body — exported for focused tests. */
export function MarketsLoadedView({ crews }: { crews: MarketsCrew[] }) {
  const locale = useLocale();

  return (
    <section className="app-markets w-full min-w-0">
      <HighContrastCard
        variant="elevated"
        padding="lg"
        className="mb-8 overflow-hidden bg-[var(--gradient-featured)]"
      >
        <p className="ref-type-muted text-xs uppercase tracking-wide text-[var(--color-accent)]">
          {t(locale, 'crew.official')}
        </p>
        <h1 className="ref-type-h2 mt-2 text-[var(--color-text)]">
          {t(locale, 'crews.flagshipTitle')}
        </h1>
        <p className="ref-type-muted mt-3 max-w-2xl text-sm leading-relaxed">
          {t(locale, 'crews.flagshipBody')}
        </p>
      </HighContrastCard>

      <SectionHeader title={t(locale, 'crews.featured')} />
      {crews.length === 0 ? (
        <p className="ref-type-muted">{t(locale, 'task.notFound')}</p>
      ) : (
        <ContentGrid>
          {crews.map((crew) => {
            const title = resolveCrewTitle(locale, crew);
            const description = resolveCrewDescription(locale, crew, crew.title_en ?? '');
            const io = formatIoLabel(locale, crew, '→');
            const duration = pickLocalized(locale, crew.duration_label);
            const slides = resolveMarketsCardSlides(locale, crew);
            const scaffold =
              slides.length === 0 ||
              (isScaffoldPreview(crew.poster) &&
                !(crew.samples ?? []).some((s) => s.kind !== 'document' && !isScaffoldPreview(s)));
            const marketStatus = resolveCrewMarketStatus(crew);
            return (
              <CrewCard
                key={crew.id}
                crewId={crew.id}
                title={title}
                description={description}
                creditsEstimate={crew.estimated_credits_min}
                official
                executable={crew.executable}
                inputOutput={io ?? undefined}
                durationLabel={duration || undefined}
                slides={slides}
                scaffoldPoster={scaffold}
                marketStatus={marketStatus}
              />
            );
          })}
        </ContentGrid>
      )}

      {crews.length > 0 ? (
        <p className="mt-6 text-xs text-[var(--color-text-muted)]" role="note">
          {crews.some((c) => resolveMarketsCardSlides(locale, c).length === 0)
            ? t(locale, 'crews.scaffoldNote')
            : t(locale, 'crews.creditsPending')}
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

export function MarketsPage() {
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
      rebootstrap: () => refresh(),
    })
      .then((result) => {
        if (cancelled) return;
        setCrews(filterExecutableOfficialCrews(result.crews.map(toMarketsCrew)));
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
  }, [bootstrapLoading, snapshot, refresh]);

  if (loading || bootstrapLoading) {
    return (
      <section className="app-markets w-full min-w-0" aria-busy="true">
        <ShowcaseSkeleton className="mb-6 h-36 w-full rounded-[var(--radius-lg)]" />
        <ShowcaseSkeleton className="mb-4 h-6 w-40" />
        <ShowcaseSkeleton className="h-56 w-full" />
      </section>
    );
  }

  return <MarketsLoadedView crews={crews} />;
}
