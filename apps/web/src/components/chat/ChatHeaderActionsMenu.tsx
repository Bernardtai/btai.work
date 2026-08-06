import { useEffect, useId, useRef } from 'react';
import { Pencil, Star, Trash2 } from 'lucide-react';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';

export type ChatHeaderActionsMenuProps = {
  open: boolean;
  onClose: () => void;
  hasCrew: boolean;
  isFavorite: boolean;
  favoritePending?: boolean;
  onToggleFavorite: () => void;
  onEditCrew: () => void;
  onDelete: () => void;
};

export function ChatHeaderActionsMenu({
  open,
  onClose,
  hasCrew,
  isFavorite,
  favoritePending = false,
  onToggleFavorite,
  onEditCrew,
  onDelete,
}: ChatHeaderActionsMenuProps) {
  const locale = useLocale();
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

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
        return;
      }
      if (!menuRef.current) return;
      const items = Array.from(
        menuRef.current.querySelectorAll<HTMLButtonElement>(
          '[role="menuitem"]:not(:disabled)',
        ),
      );
      if (items.length === 0) return;
      const active = document.activeElement as HTMLElement | null;
      const index = items.findIndex((el) => el === active);
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        const next = items[(index + 1 + items.length) % items.length];
        next?.focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        const prev = items[(index - 1 + items.length) % items.length];
        prev?.focus();
      } else if (event.key === 'Home') {
        event.preventDefault();
        items[0]?.focus();
      } else if (event.key === 'End') {
        event.preventDefault();
        items[items.length - 1]?.focus();
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    const first = menuRef.current?.querySelector<HTMLButtonElement>(
      '[role="menuitem"]:not(:disabled)',
    );
    first?.focus();

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, onClose]);

  if (!open) return null;

  const favoriteLabel = favoritePending
    ? t(locale, 'chat.favoritePending')
    : isFavorite
      ? t(locale, 'chat.removeFavorite')
      : t(locale, 'chat.addFavorite');

  return (
    <div
      ref={menuRef}
      id={menuId}
      className="ref-chat-menu ref-chat-header-menu"
      role="menu"
      aria-label={t(locale, 'chat.moreOptions')}
      data-testid="chat-header-menu"
    >
      <button
        type="button"
        className="ref-chat-menu-item"
        role="menuitem"
        disabled={!hasCrew || favoritePending}
        title={!hasCrew ? t(locale, 'chat.editCrewUnavailable') : undefined}
        aria-disabled={!hasCrew || favoritePending}
        data-testid="chat-menu-favorite"
        onClick={(event) => {
          event.stopPropagation();
          if (!hasCrew || favoritePending) return;
          onToggleFavorite();
        }}
      >
        <Star
          aria-hidden
          className={isFavorite ? 'ref-chat-menu-star-filled' : undefined}
          fill={isFavorite ? 'currentColor' : 'none'}
        />
        <span>{favoriteLabel}</span>
      </button>
      <button
        type="button"
        className="ref-chat-menu-item"
        role="menuitem"
        disabled={!hasCrew}
        title={!hasCrew ? t(locale, 'chat.editCrewUnavailable') : undefined}
        aria-disabled={!hasCrew}
        data-testid="chat-menu-edit-crew"
        onClick={(event) => {
          event.stopPropagation();
          if (!hasCrew) return;
          onEditCrew();
          onClose();
        }}
      >
        <Pencil aria-hidden />
        {t(locale, 'chat.menuEditCrew')}
      </button>
      <div className="ref-chat-menu-separator" role="separator" />
      <button
        type="button"
        className="ref-chat-menu-item ref-chat-menu-item-danger"
        role="menuitem"
        data-testid="chat-menu-delete"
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
