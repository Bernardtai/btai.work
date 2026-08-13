import { useEffect, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { APP_HOME_PATH, chatSessionPath } from '../../lib/routes';
import {
  deleteChatSession,
  getChatSessions,
  hydrateChatSessionsFromApi,
  subscribeChatSessions,
  type ChatSession,
  type ChatSessionStatus,
} from './chatSessions';

const MAX_VISIBLE_TABS = 12;

/**
 * Desktop-only horizontal session tab strip.
 * Each open chat session = one tab (like browser tabs).
 * A Home tab at far left navigates to /app.
 * Hidden on mobile (lg: only).
 */
export function SessionTabs({ pathname: pathnameOverride }: { pathname?: string }) {
  const locale = useLocale();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const currentPath = pathnameOverride ?? pathname;

  const sessions = useSyncExternalStore(subscribeChatSessions, getChatSessions, getChatSessions);

  useEffect(() => {
    void hydrateChatSessionsFromApi();
  }, []);

  // Show most recent sessions, capped to avoid overflow.
  const visibleSessions = sessions.slice(0, MAX_VISIBLE_TABS);

  function isActive(sessionPath: string): boolean {
    return currentPath === sessionPath;
  }

  function handleClose(sessionId: string, event: React.MouseEvent) {
    event.stopPropagation();
    event.preventDefault();
    void deleteChatSession(sessionId).then(() => {
      // If closing the active session, navigate to Home.
      if (currentPath === chatSessionPath(sessionId)) {
        navigate(APP_HOME_PATH);
      }
    });
  }

  return (
    <div
      className="session-tabs-strip hidden lg:flex lg:items-center lg:gap-1 lg:overflow-x-auto lg:border-b lg:border-[var(--ref-line)] lg:px-2 lg:py-1"
      data-testid="session-tabs-strip"
      role="tablist"
    >
      {/* Home tab */}
      <button
        type="button"
        role="tab"
        aria-selected={currentPath === APP_HOME_PATH}
        data-testid="session-tab-home"
        className="session-tab session-tab-home"
        onClick={() => navigate(APP_HOME_PATH)}
      >
        <span className="session-tab-label">{t(locale, 'chat.sessionTabs.home')}</span>
      </button>

      {/* Session tabs */}
      {visibleSessions.map((session) => (
        <SessionTab
          key={session.id}
          session={session}
          active={isActive(chatSessionPath(session.id))}
          onClick={() => navigate(chatSessionPath(session.id))}
          onClose={(event) => handleClose(session.id, event)}
          locale={locale}
        />
      ))}
    </div>
  );
}

function SessionTab({
  session,
  active,
  onClick,
  onClose,
  locale,
}: {
  session: ChatSession;
  active: boolean;
  onClick: () => void;
  onClose: (event: React.MouseEvent) => void;
  locale: ReturnType<typeof useLocale>;
}) {
  const status = session.status;
  const statusLabel = t(locale, `chat.status.${status}`);

  return (
    <div
      role="tab"
      aria-selected={active}
      data-testid={`session-tab-${session.id}`}
      data-status={status}
      className={`session-tab ${active ? 'session-tab-active' : ''}`}
      onClick={onClick}
    >
      <span className="session-tab-status-dot" data-status={status} title={statusLabel} aria-hidden />
      <span className="session-tab-label" title={session.title}>
        {session.title || t(locale, 'chat.untitled')}
      </span>
      <button
        type="button"
        data-testid={`session-tab-close-${session.id}`}
        className="session-tab-close-btn"
        aria-label={t(locale, 'chat.sessionTabs.closeTab')}
        onClick={onClose}
      >
        <X className="size-3" aria-hidden />
      </button>
    </div>
  );
}

export type { ChatSessionStatus };
