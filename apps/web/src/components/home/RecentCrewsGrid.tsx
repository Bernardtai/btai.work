import { CrewCard } from '../crew/CrewCard';
import { SectionHeader } from '../patterns/SectionHeader';
import { ShowcaseSkeleton } from '../showcase/ShowcaseSkeleton';
import { useBootstrap } from '../../hooks/useBootstrap';
import { useLocale } from '../../hooks/useLocale';
import { type CrewSummary } from '../../lib/api';
import { resolveCatalogCrews } from '../../lib/catalogCrews';
import { resolveCrewTitle } from '../../lib/crewDisplay';
import { resolveCrewDescription } from '../../lib/marketsCrews';
import { t } from '../../i18n';
import { useEffect, useState } from 'react';

function toCrewRecord(crew: CrewSummary): CrewSummary & { official: boolean } {
  return {
    ...crew,
    official: crew.id.startsWith('official.'),
  };
}

export function RecentCrewsGrid() {
  const locale = useLocale();
  const { snapshot, loading: bootstrapLoading, refresh } = useBootstrap();
  const [crews, setCrews] = useState<Array<CrewSummary & { official: boolean }>>([]);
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
        setCrews(result.crews.map(toCrewRecord));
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

  const recent = crews.slice(0, 4);

  if (loading || bootstrapLoading) {
    return (
      <div>
        <ShowcaseSkeleton className="mb-4 h-6 w-32" />
        <div className="grid grid-cols-2 gap-4">
          <ShowcaseSkeleton className="h-40 w-full" />
          <ShowcaseSkeleton className="h-40 w-full" />
        </div>
      </div>
    );
  }

  if (recent.length === 0) return null;

  return (
    <div>
      <SectionHeader title={t(locale, 'home.recentCrews')} />
      <div className="grid grid-cols-2 gap-4">
        {recent.map((crew) => (
          <CrewCard
            key={crew.id}
            crewId={crew.id}
            title={resolveCrewTitle(locale, crew)}
            description={resolveCrewDescription(locale, crew, crew.title_en ?? '')}
            creditsEstimate={crew.estimated_credits_min}
            official={crew.official}
            executable={crew.executable}
          />
        ))}
      </div>
    </div>
  );
}
