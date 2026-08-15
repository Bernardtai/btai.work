import { useEffect, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SectionHeader } from '../patterns/SectionHeader';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { chatSessionPath } from '../../lib/routes';
import {
  getChatSessions,
  hydrateChatSessionsFromApi,
  subscribeChatSessions,
  type ChatSession,
} from '../chat/chatSessions';

const MAX_RECENT = 5;

function sortByUpdated(a: ChatSession, b: ChatSession): number {
  const aTime = a.updatedAt ? Date.parse(a.updatedAt) : 0;
  const bTime = b.updatedAt ? Date.parse(b.updatedAt) : 0;
  return bTime - aTime;
}

/**
 * Up to 5 most recently updated chat sessions from the hydrated store.
 * Used on both desktop and mobile Home (below the prompt).
 */
export function RecentWorkSection() {
  const locale = useLocale();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const sessions = useSyncExternalStore(subscribeChatSessions, getChatSessions, getChatSessions);

  useEffect(() => {
    void hydrateChatSessionsFromApi();
  }, []);

  const recent = [...sessions].sort(sortByUpdated).slice(0, MAX_RECENT);

  return (
    <section className="home-recent-work" data-testid="home-recent-work">
      <SectionHeader title={t(locale, 'home.recentWork')} />

      {recent.length === 0 ? (
        <p className="ref-type-muted text-sm" data-testid="home-recent-work-empty">
          {t(locale, 'home.recentWorkEmpty')}
        </p>
      ) : (
        <ul className="home-recent-work-list">
          {recent.map((session) => (
            <li key={session.id}>
              <button
                type="button"
                className="home-recent-work-row"
                data-testid={`home-recent-work-${session.id}`}
                onClick={() =>
                  navigate(chatSessionPath(session.id), { state: { from: pathname } })
                }
              >
                <span className="home-recent-work-title">
                  {session.title || t(locale, 'chat.untitled')}
                </span>
                <span className="home-recent-work-meta">
                  {session.crewTitle ? (
                    <span className="home-recent-work-crew">{session.crewTitle}</span>
                  ) : null}
                  <span className="home-recent-work-status" data-status={session.status}>
                    {t(locale, `chat.status.${session.status}`)}
                  </span>
                  {session.timeLabel ? (
                    <span className="home-recent-work-time">{session.timeLabel}</span>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
