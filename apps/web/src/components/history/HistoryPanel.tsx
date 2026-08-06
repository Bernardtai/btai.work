import { useState } from 'react';
import { Clock3, Gem } from 'lucide-react';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { historyActivities, historyTabs, type HistoryTab } from './historyData';
import { HistoryActivityRow } from './HistoryActivityRow';

export function HistoryPanel({ className = '' }: { className?: string }) {
  const locale = useLocale();
  const [activeTab, setActiveTab] = useState<HistoryTab>('ongoing');
  const filtered = historyActivities.filter((item) => item.state === activeTab);

  return (
    <aside
      className={`app-history-panel-inner ref-panel ref-panel-pad flex flex-col ${className}`}
      aria-label={t(locale, 'nav.history')}
    >
      <h2 className="ref-section-title mb-3">{t(locale, 'nav.history')}</h2>
      <div className="ref-tabs mb-3" role="tablist" aria-label={t(locale, 'nav.history')}>
        {historyTabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`ref-tab ${isActive ? 'ref-tab-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {isActive ? <span className="ref-tab-highlight" /> : null}
              <span className="ref-tab-label">{t(locale, tab.labelKey)}</span>
            </button>
          );
        })}
      </div>
      <div className="ref-activity-list flex-1 overflow-y-auto">
        {filtered.map((activity) => {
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
              trailing={
                <button className="ref-play-button" type="button" aria-label="Open">
                  →
                </button>
              }
            />
          );
        })}
      </div>
    </aside>
  );
}
