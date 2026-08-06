import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { HighContrastCard } from '../cards/HighContrastCard';
import { ShowcaseSkeleton } from '../showcase/ShowcaseSkeleton';
import { useLocale } from '../../hooks/useLocale';
import type { LedgerEntry } from '../../lib/api';
import { liveTaskPath } from '../../lib/routes';
import { formatCredits, t } from '../../i18n';
import { isCaptureSpend } from './creditsAnalytics';

const ENTRY_LABELS: Record<string, string> = {
  capture: 'wallet.entry.capture',
  reserve: 'wallet.entry.reserve',
  release: 'wallet.entry.release',
  topup: 'wallet.entry.topup',
  trial_grant: 'wallet.entry.trial',
  adjustment: 'wallet.entry.adjustment',
};

const PAGE_SIZE = 20;

type CreditsActivityListProps = {
  entries: LedgerEntry[];
  loading?: boolean;
  truncated?: boolean;
};

export function CreditsActivityList({
  entries,
  loading = false,
  truncated = false,
}: CreditsActivityListProps) {
  const locale = useLocale();
  const usageEntries = useMemo(() => entries.filter(isCaptureSpend), [entries]);
  const totalPages = Math.max(1, Math.ceil(usageEntries.length / PAGE_SIZE));
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [usageEntries]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const pageEntries = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return usageEntries.slice(start, start + PAGE_SIZE);
  }, [page, usageEntries]);

  const rangeStart = usageEntries.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, usageEntries.length);
  const showPager = usageEntries.length > PAGE_SIZE;

  return (
    <HighContrastCard padding="lg" className="app-credits-activity">
      <div className="app-credits-activity-head">
        <div>
          <p className="ref-eyebrow">{t(locale, 'profile.credits.activityEyebrow')}</p>
          <h2 className="ref-type-h3 mt-1">{t(locale, 'profile.credits.activityTitle')}</h2>
        </div>
      </div>

      {loading ? (
        <div className="mt-4 space-y-3">
          <ShowcaseSkeleton className="h-12 w-full" />
          <ShowcaseSkeleton className="h-12 w-3/4" />
        </div>
      ) : usageEntries.length === 0 ? (
        <p className="ref-type-muted mt-4">{t(locale, 'profile.credits.noUsage')}</p>
      ) : (
        <>
          <ul className="app-credits-activity-list">
            {pageEntries.map((entry) => {
              const title =
                (locale === 'en'
                  ? entry.crew_title_en?.trim() || entry.crew_title?.trim()
                  : entry.crew_title?.trim() || entry.crew_title_en?.trim()) ||
                t(locale, 'profile.credits.unknownCrew');
              const taskId =
                entry.task_id ?? (entry.reference_type === 'task' ? entry.reference_id : null);
              const meta = [
                t(locale, ENTRY_LABELS[entry.entry_type] ?? 'wallet.entry.other'),
                new Date(entry.created_at).toLocaleString(locale),
              ].join(' · ');

              const body = (
                <>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{title}</p>
                    <p className="ref-type-muted text-xs mt-0.5">
                      {taskId ? (
                        <>
                          <span>{t(locale, 'profile.credits.taskLabel')}</span>
                          <span className="mx-1" aria-hidden>
                            ·
                          </span>
                        </>
                      ) : null}
                      {meta}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold text-[var(--color-error)]">
                    {formatCredits(locale, entry.amount_credits)}
                  </span>
                </>
              );

              return (
                <li key={entry.id}>
                  {taskId ? (
                    <Link to={liveTaskPath(taskId)} className="app-credits-activity-row">
                      {body}
                    </Link>
                  ) : (
                    <div className="app-credits-activity-row">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>

          {showPager ? (
            <div className="app-credits-pager" aria-label={t(locale, 'profile.credits.pagerLabel')}>
              <p className="ref-type-muted text-xs app-credits-pager-status">
                {t(locale, 'profile.credits.pagerStatus')
                  .replace('{start}', String(rangeStart))
                  .replace('{end}', String(rangeEnd))
                  .replace('{total}', String(usageEntries.length))}
              </p>
              <div className="app-credits-pager-actions">
                <button
                  type="button"
                  className="ref-secondary-button !mt-0 app-credits-pager-btn"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  {t(locale, 'profile.credits.pagerPrev')}
                </button>
                <span className="app-credits-pager-page">
                  {t(locale, 'profile.credits.pagerPage')
                    .replace('{page}', String(page))
                    .replace('{pages}', String(totalPages))}
                </span>
                <button
                  type="button"
                  className="ref-secondary-button !mt-0 app-credits-pager-btn"
                  disabled={page >= totalPages}
                  onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                >
                  {t(locale, 'profile.credits.pagerNext')}
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}

      {truncated ? (
        <p className="ref-type-muted mt-3 text-xs">{t(locale, 'profile.credits.truncatedNote')}</p>
      ) : null}
    </HighContrastCard>
  );
}
