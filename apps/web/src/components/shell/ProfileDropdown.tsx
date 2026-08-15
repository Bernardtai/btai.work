import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { UserAvatar } from './UserAvatar';
import { ProfileMenuContent } from './ProfileMenuContent';

/**
 * Desktop-only profile trigger in the session tab strip trailing area.
 * Hidden on mobile — account actions live in MobileSessionMenu instead.
 */
export function ProfileDropdown() {
  const locale = useLocale();
  const { session } = useAuth();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!session) return null;

  return (
    <div
      className="profile-dropdown hidden lg:block"
      ref={rootRef}
      data-testid="profile-dropdown"
    >
      <button
        ref={triggerRef}
        type="button"
        className="profile-dropdown-trigger"
        aria-label={t(locale, 'nav.profile')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        data-testid="profile-dropdown-trigger"
        onClick={() => setOpen((current) => !current)}
      >
        <UserAvatar variant="nav" />
      </button>

      {open ? (
        <div
          id={menuId}
          className="profile-dropdown-menu"
          role="menu"
          aria-label={t(locale, 'nav.profile')}
          data-testid="profile-dropdown-menu"
        >
          <ProfileMenuContent onNavigate={() => setOpen(false)} showHeader />
        </div>
      ) : null}
    </div>
  );
}
