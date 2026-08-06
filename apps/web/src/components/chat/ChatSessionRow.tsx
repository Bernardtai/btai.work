import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import {
  deleteChatSession,
  isChatSessionPinned,
  renameChatSession,
  togglePinChatSession,
} from './chatSessions';
import { resolveChatListIconSrc } from './chatOutputType';
import { ChatSessionActionsMenu } from './ChatSessionActionsMenu';
import { DeleteChatDialog } from './DeleteChatDialog';

export type ChatSessionRowProps = {
  sessionId: string;
  title: string;
  selected?: boolean;
  timeLabel?: string;
  outputMimeType?: string | null;
  expectedOutputType?: string | null;
  loading?: boolean;
  onClick?: () => void;
  onDeleted?: () => void;
};

const FALLBACK_ICON = '/file-icons/md.svg';

export function ChatSessionRow({
  sessionId,
  title,
  selected,
  timeLabel,
  outputMimeType,
  expectedOutputType,
  loading,
  onClick,
  onDeleted,
}: ChatSessionRowProps) {
  const locale = useLocale();
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const resolvedSrc = resolveChatListIconSrc({
    output_mime_type: outputMimeType,
    expected_output_type: expectedOutputType,
  });
  const [iconSrc, setIconSrc] = useState(resolvedSrc);
  const pinned = isChatSessionPinned(sessionId);

  useEffect(() => {
    setIconSrc(resolvedSrc);
  }, [resolvedSrc]);

  const rowClassName = [
    'ref-chat-row',
    selected ? 'ref-chat-row-selected' : '',
    loading ? 'ref-chat-row-loading' : '',
  ]
    .filter(Boolean)
    .join(' ');

  function handleEditTitle() {
    const nextTitle = window.prompt(t(locale, 'chat.editTitlePrompt'), title);
    if (nextTitle === null) return;
    void renameChatSession(sessionId, nextTitle);
  }

  async function handleConfirmDelete() {
    if (deletePending) return;
    setDeletePending(true);
    setDeleteError(null);
    try {
      const ok = await deleteChatSession(sessionId);
      if (!ok) {
        setDeleteError(t(locale, 'chat.deleteFailed'));
        return;
      }
      setDeleteOpen(false);
      onDeleted?.();
    } catch {
      setDeleteError(t(locale, 'chat.deleteFailed'));
    } finally {
      setDeletePending(false);
    }
  }

  if (loading) {
    return (
      <div className="ref-chat-row-wrap" data-testid="chat-session-row-skeleton">
        <div className={rowClassName} aria-hidden>
          <span className="ref-chat-row-icon-slot ref-chat-row-icon-skeleton" />
          <span className="ref-chat-row-main">
            <span className="ref-chat-row-title-skeleton" />
          </span>
        </div>
      </div>
    );
  }

  const typeLabel = (expectedOutputType || outputMimeType || 'md').toString();

  return (
    <div className="ref-chat-row-wrap" data-testid="chat-session-row">
      <div className={rowClassName}>
        <button type="button" className="ref-chat-row-main" onClick={onClick}>
          <span className="ref-chat-row-icon-slot">
            <img
              className="ref-chat-row-file-icon"
              src={iconSrc}
              alt=""
              width={28}
              height={28}
              decoding="async"
              data-testid="chat-session-file-icon"
              data-icon-src={iconSrc}
              onError={() => {
                if (iconSrc !== FALLBACK_ICON) setIconSrc(FALLBACK_ICON);
              }}
            />
            <span className="ref-chat-visually-hidden">{typeLabel}</span>
          </span>
          <span className="ref-chat-row-text">
            <span className="ref-chat-row-title">{title}</span>
            {timeLabel ? (
              <span className="ref-chat-row-meta" aria-hidden>
                {timeLabel}
              </span>
            ) : null}
          </span>
        </button>
        <button
          ref={menuBtnRef}
          type="button"
          className="ref-chat-row-menu-btn"
          aria-label={t(locale, 'chat.rowMenu')}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          onClick={(event) => {
            event.stopPropagation();
            setMenuOpen((open) => !open);
          }}
        >
          <MoreHorizontal aria-hidden />
        </button>
      </div>
      <ChatSessionActionsMenu
        open={menuOpen}
        pinned={pinned}
        onClose={() => {
          setMenuOpen(false);
          menuBtnRef.current?.focus();
        }}
        onEditTitle={handleEditTitle}
        onTogglePin={() => {
          void togglePinChatSession(sessionId);
        }}
        onDelete={() => {
          setDeleteError(null);
          setDeleteOpen(true);
        }}
      />
      {deleteOpen ? (
        <DeleteChatDialog
          open={deleteOpen}
          onOpenChange={(open) => {
            setDeleteOpen(open);
            if (!open) {
              setDeleteError(null);
              menuBtnRef.current?.focus();
            }
          }}
          onConfirm={handleConfirmDelete}
          pending={deletePending}
          error={deleteError}
        />
      ) : null}
    </div>
  );
}
