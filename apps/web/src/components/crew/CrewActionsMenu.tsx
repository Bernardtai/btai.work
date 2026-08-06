import { useEffect, useRef, useState } from 'react';
import { Heart, Images, MoreVertical, Share2 } from 'lucide-react';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { useShowcaseToast } from '../showcase/ShowcaseToast';
import { crewPath } from '../../lib/routes';

const FAVORITES_KEY = 'crew-favorites';

function readFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as string[];
    return new Set(parsed);
  } catch {
    return new Set();
  }
}

function writeFavorites(ids: Set<string>) {
  localStorage.setItem(FAVORITES_KEY, JSON.stringify([...ids]));
}

export type CrewActionsMenuProps = {
  crewId: string;
};

export function CrewActionsMenu({ crewId }: CrewActionsMenuProps) {
  const locale = useLocale();
  const { toast } = useShowcaseToast();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  async function handleShare() {
    const url = `${window.location.origin}${crewPath(crewId)}`;
    try {
      if (navigator.share) {
        await navigator.share({ url, title: document.title });
      } else {
        await navigator.clipboard.writeText(url);
        toast({ variant: 'success', title: t(locale, 'crewDetail.shareCopied') });
      }
    } catch {
      // User cancelled share sheet — no toast
    }
    setOpen(false);
  }

  function handleFavorite() {
    const favorites = readFavorites();
    favorites.add(crewId);
    writeFavorites(favorites);
    toast({ variant: 'success', title: t(locale, 'crewDetail.addedFavorite') });
    setOpen(false);
  }

  function handleGallery() {
    toast({ variant: 'warning', title: t(locale, 'crewDetail.gallerySoon') });
    setOpen(false);
  }

  return (
    <div ref={menuRef} className="crew-actions-menu">
      <button
        type="button"
        className="crew-subpage-header-btn"
        aria-label={t(locale, 'crewDetail.moreOptions')}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
      >
        <MoreVertical aria-hidden />
      </button>
      {open ? (
        <div className="ref-chat-menu crew-actions-dropdown" role="menu">
          <button type="button" className="ref-chat-menu-item" role="menuitem" onClick={handleFavorite}>
            <Heart aria-hidden />
            {t(locale, 'crewDetail.addFavorite')}
          </button>
          <button type="button" className="ref-chat-menu-item" role="menuitem" onClick={() => void handleShare()}>
            <Share2 aria-hidden />
            {t(locale, 'crewDetail.share')}
          </button>
          <button type="button" className="ref-chat-menu-item" role="menuitem" onClick={handleGallery}>
            <Images aria-hidden />
            {t(locale, 'crewDetail.gallery')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
