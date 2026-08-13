import { useEffect } from 'react';
import { Menu, X } from 'lucide-react';
import { useLocale } from '../../hooks/useLocale';
import { useAuth } from '../../hooks/useAuth';
import { t } from '../../i18n';
import { userDisplayName } from '../../lib/userDisplay';
import { UserAvatar } from '../shell/UserAvatar';
import { ChatSessionsList } from './ChatSessionsList';

/**
 * Mobile-only left-hand slide-in side menu.
 * Opened from a top-left hamburger button.
 * Top shows profile (avatar + name), below shows chat session list.
 * Hidden on desktop (lg:hidden).
 */
export function MobileSessionMenu({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const locale = useLocale();
  const { session } = useAuth();
  const userName = session ? userDisplayName(session.user) : t(locale, 'home.guest');

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onOpenChange(false);
    }
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onOpenChange]);

  return (
    <>
      {/* Hamburger toggle button — mobile only, top-left */}
      <button
        type="button"
        data-testid="mobile-menu-toggle"
        className="mobile-menu-toggle lg:hidden"
        aria-label={open ? t(locale, 'chat.mobileMenu.close') : t(locale, 'chat.mobileMenu.open')}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => onOpenChange(!open)}
      >
        {open ? <X aria-hidden /> : <Menu aria-hidden />}
      </button>

      {/* Backdrop */}
      {open ? (
        <div
          className="mobile-menu-backdrop lg:hidden"
          aria-hidden
          onClick={() => onOpenChange(false)}
        />
      ) : null}

      {/* Side menu panel */}
      {open ? (
        <aside
          data-testid="mobile-menu-panel"
          className="mobile-menu-panel lg:hidden"
          role="menu"
          aria-label={t(locale, 'chat.mobileMenu.sessions')}
        >
          {/* Profile section */}
          <div data-testid="mobile-menu-profile" className="mobile-menu-profile">
            <UserAvatar variant="md" />
            <span className="mobile-menu-profile-name">{userName}</span>
          </div>

          {/* Chat sessions list */}
          <div data-testid="mobile-menu-sessions" className="mobile-menu-sessions">
            <ChatSessionsList
              showSeeAll={false}
              onSessionOpen={() => onOpenChange(false)}
            />
          </div>
        </aside>
      ) : null}
    </>
  );
}
