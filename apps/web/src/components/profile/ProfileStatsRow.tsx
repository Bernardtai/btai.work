import { Gem, Layers3, ListChecks } from 'lucide-react';
import { useLocale } from '../../hooks/useLocale';
import { formatCredits, t } from '../../i18n';
import { ShowcaseSkeleton } from '../showcase/ShowcaseSkeleton';

export type ProfileStatsRowProps = {
  totalTasks: number;
  totalCrews: number;
  credits: number;
  creditsLoading?: boolean;
};

const statsConfig = [
  { key: 'totalTasks', icon: ListChecks, color: 'purple' as const },
  { key: 'totalCrews', icon: Layers3, color: 'green' as const },
  { key: 'creditsAvailable', icon: Gem, color: 'orange' as const },
] as const;

export function ProfileStatsRow({
  totalTasks,
  totalCrews,
  credits,
  creditsLoading,
}: ProfileStatsRowProps) {
  const locale = useLocale();

  const values: Record<(typeof statsConfig)[number]['key'], string> = {
    totalTasks: String(totalTasks),
    totalCrews: String(totalCrews),
    creditsAvailable: creditsLoading ? '—' : formatCredits(locale, credits),
  };

  return (
    <div className="ref-stats app-profile-stats">
      {statsConfig.map((stat) => (
        <div className={`ref-stat app-profile-stat ref-stat-${stat.color}`} key={stat.key}>
          <span className="ref-stat-icon app-profile-stat-icon" aria-hidden>
            <stat.icon />
          </span>
          <div className="app-profile-stat-body">
            <span className="ref-stat-label">{t(locale, `profile.${stat.key}`)}</span>
            {creditsLoading && stat.key === 'creditsAvailable' ? (
              <ShowcaseSkeleton className="ref-stat-value mx-auto h-5 w-14" />
            ) : (
              <span className="ref-stat-value">{values[stat.key]}</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
