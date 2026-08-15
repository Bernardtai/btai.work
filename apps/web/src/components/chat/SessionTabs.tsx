import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LayoutGrid, LoaderCircle, Pin, X } from 'lucide-react';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { APP_HOME_PATH, chatSessionIdFromPath, chatSessionPath } from '../../lib/routes';
import { CreditDisplay } from '../shell/CreditDisplay';
import { ProfileDropdown } from '../shell/ProfileDropdown';
import {
  deleteChatSession,
  getChatSessions,
  hydrateChatSessionsFromApi,
  subscribeChatSessions,
  type ChatSession,
  type ChatSessionStatus,
} from './chatSessions';
import { getCachedCrewRun } from './crewRunHelpers';

const MAX_VISIBLE_TABS = 12;
const TAB_ORDER_STORAGE_KEY = 'btai.sessionTabOrder.v1';

/**
 * Keep existing tab order; prepend newly seen sessions; drop closed ones.
 * New chats land next to Home and become selectable immediately.
 * Clicking or updating an existing chat must not jump that tab to the left.
 */
export function stableSessionTabOrder(previousIds: string[], sessionIds: string[]): string[] {
  const live = new Set(sessionIds);
  const kept = previousIds.filter((id) => live.has(id));
  const keptSet = new Set(kept);
  const incoming = sessionIds.filter((id) => !keptSet.has(id));
  return [...incoming, ...kept];
}

export function applyStableSessionTabOrder(
  sessions: ChatSession[],
  previousIds: string[],
): ChatSession[] {
  const byId = new Map(sessions.map((session) => [session.id, session]));
  return stableSessionTabOrder(
    previousIds,
    sessions.map((session) => session.id),
  )
    .map((id) => byId.get(id))
    .filter((session): session is ChatSession => Boolean(session));
}

/** Cap normal view, always include active without moving it to the front. */
export function pickVisibleSessions(
  sessions: ChatSession[],
  activeSessionId: string | null,
  pinnedOnly: boolean,
): ChatSession[] {
  if (pinnedOnly) return sessions.filter((session) => session.pinned);

  const capped = sessions.slice(0, MAX_VISIBLE_TABS);
  if (!activeSessionId || capped.some((session) => session.id === activeSessionId)) {
    return capped;
  }

  const active = sessions.find((session) => session.id === activeSessionId);
  if (!active) return capped;
  return [...capped.slice(0, Math.max(0, MAX_VISIBLE_TABS - 1)), active];
}

export function sessionHasRunningCrew(session: ChatSession): boolean {
  return (session.messages ?? []).some((message) => {
    if (message.crewRun?.status === 'running') return true;
    return getCachedCrewRun(message.id)?.status === 'running';
  });
}

/** Move `fromId` to the slot currently occupied by `toId`. Local order only. */
export function moveSessionTab(ids: string[], fromId: string, toId: string): string[] {
  const from = ids.indexOf(fromId);
  const to = ids.indexOf(toId);
  if (from < 0 || to < 0 || from === to) return ids;
  const next = [...ids];
  const [item] = next.splice(from, 1);
  if (!item) return ids;
  next.splice(to, 0, item);
  return next;
}

export function readLocalSessionTabOrder(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(TAB_ORDER_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string' && id.length > 0);
  } catch {
    return [];
  }
}

export function writeLocalSessionTabOrder(ids: string[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(TAB_ORDER_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Quota / private mode — order still works in memory this session.
  }
}

/**
 * Desktop-only top bar:
 * [工作台 + pin filter] | scrollable chips | [Credits + Profile]
 * Home stays fixed; only the middle lane scrolls on overflow.
 */
export function SessionTabs({ pathname: pathnameOverride }: { pathname?: string }) {
  const locale = useLocale();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const { pathname } = useLocation();
  const currentPath = pathnameOverride ?? pathname;
  const [pinnedOnly, setPinnedOnly] = useState(false);

  const sessions = useSyncExternalStore(subscribeChatSessions, getChatSessions, getChatSessions);
  const [tabOrderIds, setTabOrderIds] = useState<string[]>(readLocalSessionTabOrder);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    if (!isDesktop) return;
    void hydrateChatSessionsFromApi();
  }, [isDesktop]);

  const orderedSessions = applyStableSessionTabOrder(sessions, tabOrderIds);
  const mergedOrderKey = orderedSessions.map((session) => session.id).join('\0');
  const storedOrderKey = tabOrderIds.join('\0');
  const activeSessionId = chatSessionIdFromPath(currentPath);

  useEffect(() => {
    if (mergedOrderKey === storedOrderKey) return;
    const nextIds = mergedOrderKey ? mergedOrderKey.split('\0') : [];
    setTabOrderIds(nextIds);
    writeLocalSessionTabOrder(nextIds);
  }, [mergedOrderKey, storedOrderKey]);

  useEffect(() => {
    if (!isDesktop || !activeSessionId) return;
    const tab = document.querySelector<HTMLElement>(
      `[data-testid="session-tab-${activeSessionId}"]`,
    );
    if (!tab) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    tab.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, [activeSessionId, isDesktop, mergedOrderKey]);

  if (!isDesktop) return null;

  const homeActive = currentPath === APP_HOME_PATH || currentPath === `${APP_HOME_PATH}/`;
  const visibleSessions = pickVisibleSessions(orderedSessions, activeSessionId, pinnedOnly);
  const pinnedCount = sessions.filter((session) => session.pinned).length;

  function commitTabOrder(nextIds: string[]) {
    setTabOrderIds(nextIds);
    writeLocalSessionTabOrder(nextIds);
  }

  function handleReorder(fromId: string, toId: string) {
    const currentIds = orderedSessions.map((session) => session.id);
    const nextIds = moveSessionTab(currentIds, fromId, toId);
    if (nextIds === currentIds || nextIds.join('\0') === currentIds.join('\0')) return;
    suppressClickRef.current = true;
    commitTabOrder(nextIds);
  }

  function handleClose(sessionId: string, event: React.MouseEvent) {
    event.stopPropagation();
    event.preventDefault();
    void deleteChatSession(sessionId).then(() => {
      if (currentPath === chatSessionPath(sessionId)) {
        navigate(APP_HOME_PATH);
      }
    });
  }

  return (
    <div
      className="session-tabs-strip"
      data-testid="session-tabs-strip"
      data-pin-filter={pinnedOnly ? 'on' : 'off'}
      role="tablist"
    >
      <div className="session-tabs-leading" data-testid="session-tabs-leading">
        <button
          type="button"
          role="tab"
          aria-selected={homeActive}
          data-testid="session-tab-home"
          className={`session-tab session-tab-home${homeActive ? ' session-tab-active' : ''}`}
          onClick={() => navigate(APP_HOME_PATH)}
        >
          <LayoutGrid className="session-tab-home-icon" aria-hidden />
          <span className="session-tab-label">{t(locale, 'nav.home')}</span>
        </button>

        <button
          type="button"
          data-testid="session-tabs-pin-filter"
          className={`session-tabs-pin-btn${pinnedOnly ? ' session-tabs-pin-btn-active' : ''}`}
          aria-pressed={pinnedOnly}
          aria-label={
            pinnedOnly
              ? t(locale, 'chat.sessionTabs.pinFilterOn')
              : t(locale, 'chat.sessionTabs.pinFilter')
          }
          title={
            pinnedOnly
              ? t(locale, 'chat.sessionTabs.pinFilterOn')
              : t(locale, 'chat.sessionTabs.pinFilter')
          }
          onClick={() => setPinnedOnly((current) => !current)}
        >
          <Pin className="session-tabs-pin-icon" aria-hidden />
          {pinnedCount > 0 ? (
            <span className="session-tabs-pin-count" data-testid="session-tabs-pin-count">
              {pinnedCount}
            </span>
          ) : null}
        </button>
      </div>

      <div className="session-tabs-scroll" data-testid="session-tabs-scroll">
        {visibleSessions.length === 0 && pinnedOnly ? (
          <p className="session-tabs-empty" data-testid="session-tabs-pinned-empty">
            {t(locale, 'chat.sessionTabs.pinnedEmpty')}
          </p>
        ) : null}

        {visibleSessions.map((session) => (
          <SessionTab
            key={session.id}
            session={session}
            active={session.id === activeSessionId}
            pinnedStyle={Boolean(session.pinned) && pinnedOnly}
            dragging={draggingId === session.id}
            dropTarget={dropTargetId === session.id && draggingId !== session.id}
            onClick={() => {
              if (suppressClickRef.current) {
                suppressClickRef.current = false;
                return;
              }
              navigate(chatSessionPath(session.id));
            }}
            onClose={(event) => handleClose(session.id, event)}
            onDragStartTab={() => {
              setDraggingId(session.id);
              setDropTargetId(null);
            }}
            onDragOverTab={() => {
              setDropTargetId(session.id);
            }}
            onDropTab={(fromId) => {
              handleReorder(fromId, session.id);
              setDraggingId(null);
              setDropTargetId(null);
            }}
            onDragEndTab={() => {
              setDraggingId(null);
              setDropTargetId(null);
            }}
            locale={locale}
          />
        ))}
      </div>

      <div className="session-tabs-trailing" data-testid="session-tabs-trailing">
        <CreditDisplay />
        <ProfileDropdown />
      </div>
    </div>
  );
}

function SessionTab({
  session,
  active,
  pinnedStyle,
  dragging,
  dropTarget,
  onClick,
  onClose,
  onDragStartTab,
  onDragOverTab,
  onDropTab,
  onDragEndTab,
  locale,
}: {
  session: ChatSession;
  active: boolean;
  pinnedStyle: boolean;
  dragging: boolean;
  dropTarget: boolean;
  onClick: () => void;
  onClose: (event: React.MouseEvent) => void;
  onDragStartTab: () => void;
  onDragOverTab: () => void;
  onDropTab: (fromId: string) => void;
  onDragEndTab: () => void;
  locale: ReturnType<typeof useLocale>;
}) {
  const status = session.status;
  const running = sessionHasRunningCrew(session);
  const statusLabel = running
    ? t(locale, 'chat.sessionTabs.crewRunning')
    : t(locale, `chat.status.${status}`);

  return (
    <div
      role="tab"
      aria-selected={active}
      aria-grabbed={dragging}
      draggable
      data-testid={`session-tab-${session.id}`}
      data-status={status}
      data-running={running ? 'true' : 'false'}
      data-pinned={session.pinned ? 'true' : 'false'}
      data-dragging={dragging ? 'true' : 'false'}
      title={t(locale, 'chat.sessionTabs.reorder')}
      className={[
        'session-tab',
        'session-tab-chip',
        active ? 'session-tab-active' : '',
        running ? 'session-tab-chip-running' : '',
        pinnedStyle ? 'session-tab-chip-pinned' : '',
        dragging ? 'session-tab-chip-dragging' : '',
        dropTarget ? 'session-tab-chip-drop-target' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={onClick}
      onDragStart={(event) => {
        if ((event.target as HTMLElement).closest('.session-tab-close-btn')) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', session.id);
        onDragStartTab();
      }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        onDragOverTab();
      }}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        const fromId = event.dataTransfer.getData('text/plain');
        if (fromId) onDropTab(fromId);
      }}
      onDragEnd={onDragEndTab}
    >
      {running ? <span className="session-tab-running-halo" aria-hidden /> : null}
      <span className="session-tab-chip-face">
        {running ? (
          <LoaderCircle
            className="session-tab-running-icon ref-spinning-icon"
            data-testid={`session-tab-running-${session.id}`}
            title={statusLabel}
            aria-hidden
          />
        ) : (
          <span className="session-tab-status-dot" data-status={status} title={statusLabel} aria-hidden />
        )}
        <span className="session-tab-label" title={session.title}>
          {session.title || t(locale, 'chat.untitled')}
        </span>
        <button
          type="button"
          data-testid={`session-tab-close-${session.id}`}
          className="session-tab-close-btn"
          aria-label={t(locale, 'chat.sessionTabs.closeTab')}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={onClose}
        >
          <X className="size-3" aria-hidden />
        </button>
      </span>
    </div>
  );
}

export type { ChatSessionStatus };
