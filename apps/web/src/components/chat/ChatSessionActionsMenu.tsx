import { useEffect, useRef } from 'react';
import { ArrowUpToLine, Pencil, Trash2 } from 'lucide-react';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';

export type ChatSessionActionsMenuProps = {
  open: boolean;
  pinned: boolean;
  onClose: () => void;
  onEditTitle: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
};

export function ChatSessionActionsMenu({
  open,
  pinned,
  onClose,
  onEditTitle,
  onTogglePin,
  onDelete,
}: ChatSessionActionsMenuProps) {
  const locale = useLocale();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        onClose();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div ref={menuRef} className="ref-chat-menu" role="menu">
      <button
        type="button"
        className="ref-chat-menu-item"
        role="menuitem"
        onClick={(event) => {
          event.stopPropagation();
          onEditTitle();
          onClose();
        }}
      >
        <Pencil aria-hidden />
        {t(locale, 'chat.editTitle')}
      </button>
      <button
        type="button"
        className="ref-chat-menu-item"
        role="menuitem"
        onClick={(event) => {
          event.stopPropagation();
          onTogglePin();
          onClose();
        }}
      >
        <ArrowUpToLine aria-hidden />
        {pinned ? t(locale, 'chat.unpin') : t(locale, 'chat.pin')}
      </button>
      <button
        type="button"
        className="ref-chat-menu-item ref-chat-menu-item-danger"
        role="menuitem"
        onClick={(event) => {
          event.stopPropagation();
          onDelete();
          onClose();
        }}
      >
        <Trash2 aria-hidden />
        {t(locale, 'chat.delete')}
      </button>
    </div>
  );
}
