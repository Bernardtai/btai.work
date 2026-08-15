import { useEffect, useState } from 'react';
import { BriefcaseBusiness, ChevronDown, Store, UsersRound, X, Menu } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useLocale } from '../../hooks/useLocale';
import { useAuth } from '../../hooks/useAuth';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { t } from '../../i18n';
import { navTabs } from '../../lib/routes';
import { userDisplayName } from '../../lib/userDisplay';
import { CreditDisplay } from '../shell/CreditDisplay';
import { ProfileMenuContent } from '../shell/ProfileMenuContent';
import { UserAvatar } from '../shell/UserAvatar';
import { ChatSessionsList } from './ChatSessionsList';

function NavIcon({ tabId }: { tabId: string }) {
  switch (tabId) {
    case 'home':
      return <BriefcaseBusiness />;
    case 'myCrews':
      return <UsersRound />;
    case 'markets':
      return <Store />;
    default:
      return null;
  }
}

/**
 * Mobile-only left-hand slide-in side menu — the sole primary navigation.
 * Profile expands an account submenu (same items as desktop ProfileDropdown)
 * instead of navigating straight to /app/profile.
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
  const isDesktop = useIsDesktop();
  const [accountOpen, setAccountOpen] = useState(false);
  const userName = session ? userDisplayName(session.user) : t(locale, 'home.guest');
  const primaryTabs = navTabs.filter((tab) => tab.id !== 'profile');

  useEffect(() => {
    if (isDesktop && open) onOpenChange(false);
  }, [isDesktop, open, onOpenChange]);

  useEffect(() => {
    if (!open) setAccountOpen(false);
  }, [open]);

  useEffect(() => {
    if (!open || isDesktop) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (accountOpen) {
          setAccountOpen(false);
          return;
        }
        onOpenChange(false);
      }
    }
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onOpenChange, isDesktop, accountOpen]);

  if (isDesktop) return null;

  return (
    <>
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

      <div
        className="mobile-credit-chip lg:hidden"
        data-testid="mobile-credit-chip"
      >
        <CreditDisplay />
      </div>

      {open ? (
        <div
          className="mobile-menu-backdrop lg:hidden"
          aria-hidden
          onClick={() => onOpenChange(false)}
        />
      ) : null}

      {open ? (
        <aside
          data-testid="mobile-menu-panel"
          className="mobile-menu-panel lg:hidden"
          role="menu"
          aria-label={t(locale, 'chat.mobileMenu.sessions')}
        >
          <div data-testid="mobile-menu-profile" className="mobile-menu-profile">
            <UserAvatar variant="md" />
            <div className="mobile-menu-profile-meta">
              <span className="mobile-menu-profile-name">{userName}</span>
              {session?.user.email ? (
                <span className="mobile-menu-profile-email">{session.user.email}</span>
              ) : null}
            </div>
          </div>

          <div className="mobile-menu-credits" data-testid="mobile-menu-credits">
            <CreditDisplay />
          </div>

          <nav
            className="mobile-menu-nav"
            aria-label={t(locale, 'chat.mobileMenu.nav')}
            data-testid="mobile-menu-nav"
          >
            {primaryTabs.map((tab) => (
              <NavLink
                key={tab.id}
                to={tab.to}
                end={tab.end}
                role="menuitem"
                className={({ isActive }) =>
                  `mobile-menu-nav-item${isActive ? ' mobile-menu-nav-item-active' : ''}`
                }
                onClick={() => onOpenChange(false)}
              >
                <span className="mobile-menu-nav-icon" aria-hidden>
                  <NavIcon tabId={tab.id} />
                </span>
                <span>{t(locale, tab.labelKey)}</span>
              </NavLink>
            ))}

            <button
              type="button"
              role="menuitem"
              data-testid="mobile-menu-account-toggle"
              className={`mobile-menu-nav-item mobile-menu-account-toggle${accountOpen ? ' mobile-menu-nav-item-active' : ''}`}
              aria-expanded={accountOpen}
              aria-controls="mobile-menu-account-submenu"
              onClick={() => setAccountOpen((current) => !current)}
            >
              <span className="mobile-menu-nav-icon" aria-hidden>
                <UserAvatar variant="nav" />
              </span>
              <span className="mobile-menu-account-label">{t(locale, 'nav.profile')}</span>
              <ChevronDown
                className={`mobile-menu-account-chevron${accountOpen ? ' mobile-menu-account-chevron-open' : ''}`}
                aria-hidden
              />
            </button>

            {accountOpen ? (
              <div
                id="mobile-menu-account-submenu"
                className="mobile-menu-account-submenu"
                data-testid="mobile-menu-account-submenu"
                role="group"
                aria-label={t(locale, 'chat.mobileMenu.account')}
              >
                <ProfileMenuContent
                  showHeader={false}
                  onNavigate={() => onOpenChange(false)}
                  className="mobile-menu-account-content"
                />
              </div>
            ) : null}
          </nav>

          <div data-testid="mobile-menu-sessions" className="mobile-menu-sessions">
            <p className="mobile-menu-section-label">{t(locale, 'chat.mobileMenu.sessions')}</p>
            <ChatSessionsList showSeeAll={false} onSessionOpen={() => onOpenChange(false)} />
          </div>
        </aside>
      ) : null}
    </>
  );
}
