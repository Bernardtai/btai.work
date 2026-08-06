import { useEffect, useState, useSyncExternalStore, useCallback } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { APP_CHATS_PATH, APP_HOME_PATH, chatSessionPath } from '../../lib/routes';
import {
  getChatSessions,
  hydrateChatSessionsFromApi,
  subscribeChatSessions,
} from './chatSessions';
import { ChatSessionRow } from './ChatSessionRow';

export type ChatSessionsListProps = {
  className?: string;
  selectedSessionId?: string;
  onSessionOpen?: () => void;
  showSeeAll?: boolean;
};

export function ChatSessionsList({
  className = '',
  selectedSessionId,
  onSessionOpen,
  showSeeAll = true,
}: ChatSessionsListProps) {
  const locale = useLocale();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const sessions = useSyncExternalStore(subscribeChatSessions, getChatSessions, getChatSessions);
  const [sectionOpen, setSectionOpen] = useState(true);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void hydrateChatSessionsFromApi().finally(() => {
      if (!cancelled) setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function openSession(sessionId: string) {
    onSessionOpen?.();
    navigate(chatSessionPath(sessionId), { state: { from: pathname } });
  }

  const handleNewChat = useCallback(() => {
    onSessionOpen?.();
    navigate(APP_HOME_PATH);
  }, [navigate, onSessionOpen]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;

      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest('input, textarea, select, [contenteditable="true"]'))
      ) {
        return;
      }

      event.preventDefault();
      handleNewChat();
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNewChat]);

  const showSkeleton = !hydrated && sessions.length === 0;

  return (
    <div className={`ref-chat-list-shell ${className}`}>
      <div className="ref-chat-list-sticky-new">
        <button type="button" className="ref-chat-new-btn" onClick={handleNewChat}>
          <span className="ref-chat-new-btn-icon" aria-hidden>
            <Plus />
          </span>
          <span className="ref-chat-new-btn-label">{t(locale, 'chat.newChat')}</span>
          <span className="ref-chat-kbd-group" aria-hidden>
            <kbd className="ref-chat-kbd">⌘</kbd>
            <kbd className="ref-chat-kbd">K</kbd>
          </span>
        </button>
      </div>

      <div className="ref-chat-section-head">
        <button
          type="button"
          className="ref-chat-section-toggle"
          aria-expanded={sectionOpen}
          onClick={() => setSectionOpen((open) => !open)}
        >
          <span>{t(locale, 'chat.title')}</span>
          <ChevronDown aria-hidden />
        </button>
        {showSeeAll ? (
          <Link to={APP_CHATS_PATH} className="ref-chat-see-all" onClick={() => onSessionOpen?.()}>
            {t(locale, 'section.seeAll')}
          </Link>
        ) : null}
      </div>

      {sectionOpen ? (
        <div className="ref-chat-list" data-testid="chat-sessions-list">
          {showSkeleton
            ? [0, 1, 2, 3].map((index) => (
                <ChatSessionRow
                  key={`skeleton-${index}`}
                  sessionId={`skeleton-${index}`}
                  title=""
                  loading
                />
              ))
            : null}
          {!showSkeleton && sessions.length === 0 ? (
            <p className="ref-chat-list-empty ref-type-muted">{t(locale, 'chat.emptySessions')}</p>
          ) : null}
          {!showSkeleton
            ? sessions.map((session) => (
                <ChatSessionRow
                  key={session.id}
                  sessionId={session.id}
                  title={session.title}
                  timeLabel={session.timeLabel}
                  outputMimeType={session.outputMimeType}
                  expectedOutputType={session.expectedOutputType}
                  selected={session.id === selectedSessionId}
                  onClick={() => openSession(session.id)}
                  onDeleted={() => {
                    if (session.id === selectedSessionId) {
                      navigate(APP_HOME_PATH, { replace: true });
                    }
                  }}
                />
              ))
            : null}
        </div>
      ) : null}
    </div>
  );
}
