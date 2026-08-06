import { NavLink, useLocation } from 'react-router-dom';
import { BriefcaseBusiness, Store, UsersRound } from 'lucide-react';
import { Logo } from '../components/Logo';
import { CreditDisplay } from '../components/shell/CreditDisplay';
import { LocaleSwitcher } from '../components/shell/LocaleSwitcher';
import { ThemeModeToggle } from '../components/shell/ThemeModeToggle';
import { UserAvatar } from '../components/shell/UserAvatar';
import { useAuth } from '../hooks/useAuth';
import { useLocale } from '../hooks/useLocale';
import { t } from '../i18n';
import { APP_HOME_PATH, navTabs } from '../lib/routes';
import { truncateNavLabel, userDisplayName } from '../lib/userDisplay';
import { cn } from '../lib/utils';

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

function navClassName(isActive: boolean) {
  return cn(
    'ref-sidebar-nav-item',
    isActive && 'ref-sidebar-nav-item-active',
  );
}

function tabLabel(
  tabId: string,
  labelKey: string,
  locale: ReturnType<typeof useLocale>,
  session: ReturnType<typeof useAuth>['session'],
) {
  if (tabId === 'profile' && session) {
    return truncateNavLabel(userDisplayName(session.user), 14);
  }
  return t(locale, labelKey);
}

function isTabActive(pathname: string, to: string, end?: boolean): boolean {
  if (end) return pathname === to;
  return pathname === to || pathname.startsWith(`${to}/`);
}

export function DesktopSidebar() {
  const locale = useLocale();
  const { session } = useAuth();
  const { pathname } = useLocation();

  return (
    <aside className="app-sidebar hidden lg:flex">
      <div className="flex min-h-14 shrink-0 items-center border-b border-[var(--ref-line)] px-5">
        <Logo size="sidebar" to={APP_HOME_PATH} />
      </div>
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3" aria-label="Main">
        {navTabs.map((item) => {
          const active = isTabActive(pathname, item.to, item.end);
          return (
            <NavLink
              key={item.id}
              to={item.to}
              end={item.end}
              className={() => navClassName(active)}
            >
              {active ? <span className="ref-sidebar-nav-highlight" aria-hidden /> : null}
              <span className="ref-sidebar-nav-icon" aria-hidden>
                <NavIcon tabId={item.id} />
              </span>
              <span className="ref-sidebar-nav-label">
                {tabLabel(item.id, item.labelKey, locale, session)}
              </span>
            </NavLink>
          );
        })}
      </nav>
      <div className="shrink-0 border-t border-[var(--ref-line)] p-3">
        <div className="mb-3 flex items-center gap-2">
          <LocaleSwitcher />
          <ThemeModeToggle />
        </div>
        <CreditDisplay />
      </div>
    </aside>
  );
}
