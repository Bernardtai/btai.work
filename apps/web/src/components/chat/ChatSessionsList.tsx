import { useEffect, useRef, useState, useSyncExternalStore, useCallback } from 'react';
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

const PAGE_SIZE = 20;
const SCROLL_THRESHOLD = 24;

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
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    void hydrateChatSessionsFromApi().finally(() => {
      if (!cancelled) setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Reset visibleCount when sessions change (e.g. hydration, deletion).
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [sessions.length]);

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

  // Scroll handler for infinite scroll
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const { scrollTop, clientHeight, scrollHeight } = el;
    if (scrollTop + clientHeight >= scrollHeight - SCROLL_THRESHOLD) {
      setVisibleCount((prev) => {
        if (prev >= sessions.length) return prev;
        return Math.min(prev + PAGE_SIZE, sessions.length);
      });
    }
  }, [sessions.length]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, [handleScroll]);

  const showSkeleton = !hydrated && sessions.length === 0;

  // Build ordered list: pinned first, then unpinned (store already sorts this way, but be explicit)
  const pinnedSessions = sessions.filter((s) => s.pinned);
  const unpinnedSessions = sessions.filter((s) => !s.pinned);
  const ordered = [...pinnedSessions, ...unpinnedSessions];
  const hasPinned = pinnedSessions.length > 0;

  // Slice for visible portion across the combined ordered list
  const visibleSessions = ordered.slice(0, visibleCount);
  const visiblePinned = hasPinned ? visibleSessions.filter((s) => s.pinned) : [];
  const visibleUnpinned = visibleSessions.filter((s) => !s.pinned);
  const hasMore = visibleCount < ordered.length;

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

      <div className="ref-chat-list" ref={scrollRef} data-testid="chat-sessions-list">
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
        {!showSkeleton && sessions.length > 0 ? (
          <>
            {/* Pin group: always visible when pinned sessions exist */}
            {hasPinned && (
              <>
                <div className="ref-chat-pinned-header" data-testid="pinned-section-header">
                  {t(locale, 'chat.pinnedSection')}
                </div>
                {visiblePinned.map((session) => (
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
                ))}
              </>
            )}
            {/* Main section header: toggles unpinned rows */}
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
            {/* Unpinned rows */}
            {sectionOpen && visibleUnpinned.map((session) => (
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
            ))}
            {/* Load more indicator */}
            {hasMore && (
              <div className="ref-chat-list-load-more" data-testid="load-more-indicator">
                loading more…
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
