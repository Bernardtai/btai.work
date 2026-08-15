import { Link, useNavigate } from 'react-router-dom';
import {
  CircleHelp,
  Code2,
  Coins,
  CreditCard,
  KeyRound,
  LogOut,
  Settings,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import {
  APP_PROFILE_API_KEY_PATH,
  APP_PROFILE_CREDITS_PATH,
  APP_PROFILE_DEVELOPERS_PATH,
  APP_PROFILE_HELP_PATH,
  APP_PROFILE_PATH,
  APP_PROFILE_SETTINGS_PATH,
  APP_PROFILE_SUBSCRIPTION_PATH,
} from '../../lib/routes';
import { userDisplayName } from '../../lib/userDisplay';
import { LocaleSwitcher } from './LocaleSwitcher';
import { ThemeModeToggle } from './ThemeModeToggle';
import { UserAvatar } from './UserAvatar';

export const PROFILE_MENU_ITEMS = [
  { key: 'credits', to: APP_PROFILE_CREDITS_PATH, icon: Coins },
  { key: 'subscription', to: APP_PROFILE_SUBSCRIPTION_PATH, icon: CreditCard },
  { key: 'apiKey', to: APP_PROFILE_API_KEY_PATH, icon: KeyRound },
  { key: 'developers', to: APP_PROFILE_DEVELOPERS_PATH, icon: Code2 },
  { key: 'help', to: APP_PROFILE_HELP_PATH, icon: CircleHelp },
  { key: 'settings', to: APP_PROFILE_SETTINGS_PATH, icon: Settings },
] as const;

export type ProfileMenuContentProps = {
  /** Called after any navigation / logout so parents can close overlays. */
  onNavigate?: () => void;
  /** Include avatar + name header linking to profile hub. */
  showHeader?: boolean;
  className?: string;
};

/**
 * Shared account menu body used by desktop ProfileDropdown and mobile side-menu submenu.
 */
export function ProfileMenuContent({
  onNavigate,
  showHeader = true,
  className,
}: ProfileMenuContentProps) {
  const locale = useLocale();
  const navigate = useNavigate();
  const { session, signOut } = useAuth();

  if (!session) return null;

  const name = userDisplayName(session.user);

  function handleLogout() {
    onNavigate?.();
    signOut();
    navigate('/login', { replace: true });
  }

  return (
    <div className={className} data-testid="profile-menu-content">
      {showHeader ? (
        <Link
          to={APP_PROFILE_PATH}
          className="profile-dropdown-header"
          role="menuitem"
          onClick={() => onNavigate?.()}
        >
          <UserAvatar variant="md" />
          <span className="profile-dropdown-identity">
            <span className="profile-dropdown-name">{name}</span>
            <span className="profile-dropdown-email">{session.user.email}</span>
          </span>
        </Link>
      ) : null}

      <div className="profile-dropdown-tools">
        <LocaleSwitcher />
        <ThemeModeToggle />
      </div>

      <ul className="profile-dropdown-list">
        <li>
          <Link
            to={APP_PROFILE_PATH}
            className="profile-dropdown-item"
            role="menuitem"
            data-testid="profile-menu-hub"
            onClick={() => onNavigate?.()}
          >
            <span className="profile-dropdown-item-icon" aria-hidden>
              <UserRound />
            </span>
            <span>{t(locale, 'nav.profile')}</span>
          </Link>
        </li>
        {PROFILE_MENU_ITEMS.map((item) => (
          <li key={item.key}>
            <Link
              to={item.to}
              className="profile-dropdown-item"
              role="menuitem"
              onClick={() => onNavigate?.()}
            >
              <span className="profile-dropdown-item-icon" aria-hidden>
                <item.icon />
              </span>
              <span>{t(locale, `profile.menu.${item.key}`)}</span>
            </Link>
          </li>
        ))}
      </ul>

      <button
        type="button"
        className="profile-dropdown-item profile-dropdown-logout"
        role="menuitem"
        data-testid="profile-dropdown-logout"
        onClick={handleLogout}
      >
        <span className="profile-dropdown-item-icon" aria-hidden>
          <LogOut />
        </span>
        <span>{t(locale, 'profile.signOut')}</span>
      </button>
    </div>
  );
}
