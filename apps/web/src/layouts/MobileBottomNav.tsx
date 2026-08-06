import { NavLink, useLocation } from 'react-router-dom';
import { BriefcaseBusiness, Store, UsersRound } from 'lucide-react';
import { UserAvatar } from '../components/shell/UserAvatar';
import { useAuth } from '../hooks/useAuth';
import { useLocale } from '../hooks/useLocale';
import { t } from '../i18n';
import { navTabs } from '../lib/routes';
import { truncateNavLabel, userDisplayName } from '../lib/userDisplay';

function NavIcon({ tabId }: { tabId: string }) {
  switch (tabId) {
    case 'home':
      return <BriefcaseBusiness />;
    case 'myCrews':
      return <UsersRound />;
    case 'markets':
      return <Store />;
    case 'profile':
      return <UserAvatar variant="nav" />;
    default:
      return null;
  }
}

function tabLabel(tabId: string, labelKey: string, locale: ReturnType<typeof useLocale>, session: ReturnType<typeof useAuth>['session']) {
  if (tabId === 'profile' && session) {
    return truncateNavLabel(userDisplayName(session.user));
  }
  return t(locale, labelKey);
}

function isTabActive(pathname: string, to: string, end?: boolean): boolean {
  if (end) return pathname === to;
  return pathname === to || pathname.startsWith(`${to}/`);
}

export function MobileBottomNav() {
  const locale = useLocale();
  const { session } = useAuth();
  const { pathname } = useLocation();

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-[var(--z-sticky)] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden"
      aria-label="Mobile navigation"
    >
      <div className="ref-bottom-nav">
        {navTabs.map(({ id, to, labelKey, end }) => {
          const active = isTabActive(pathname, to, end);
          return (
            <NavLink
              key={id}
              to={to}
              end={end}
              className={() => `ref-nav-item${active ? ' ref-nav-active' : ''}`}
            >
              {active ? <span className="ref-nav-highlight" /> : null}
              <span className="ref-nav-icon" aria-hidden>
                <NavIcon tabId={id} />
              </span>
              <span className="ref-nav-copy">{tabLabel(id, labelKey, locale, session)}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
