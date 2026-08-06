import { useEffect } from 'react';
import { Clock3, Gem, X } from 'lucide-react';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { historyActivities } from './historyData';
import { HistoryActivityRow } from './HistoryActivityRow';

export type HistoryDrawerProps = {
  open: boolean;
  onClose: () => void;
};

export function HistoryDrawer({ open, onClose }: HistoryDrawerProps) {
  const locale = useLocale();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[var(--z-modal)] lg:hidden" role="presentation">
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        aria-label={t(locale, 'common.close')}
        onClick={onClose}
      />
      <aside
        className="ref-panel ref-panel-pad absolute inset-y-0 left-0 flex w-[min(320px,88vw)] flex-col !rounded-none shadow-xl"
        aria-label={t(locale, 'nav.history')}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="ref-section-title">{t(locale, 'nav.history')}</h2>
          <button type="button" className="ref-filter" aria-label={t(locale, 'common.close')} onClick={onClose}>
            <X aria-hidden />
          </button>
        </div>
        <div className="ref-activity-list flex-1 overflow-y-auto">
          {historyActivities.slice(0, 6).map((activity) => {
            const ActivityIcon = activity.icon;
            return (
              <HistoryActivityRow
                key={activity.id}
                icon={ActivityIcon}
                title={activity.title}
                subtitle={activity.owner}
                meta={
                  <>
                    <span>
                      <Gem aria-hidden /> {activity.credits}
                    </span>
                    <span>
                      <Clock3 aria-hidden /> {activity.time}
                    </span>
                  </>
                }
              />
            );
          })}
        </div>
      </aside>
    </div>
  );
}
