import { ChevronRight, CircleHelp, Code2, Coins, CreditCard, KeyRound, LogOut, Settings } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import {
  APP_PROFILE_API_KEY_PATH,
  APP_PROFILE_CREDITS_PATH,
  APP_PROFILE_DEVELOPERS_PATH,
  APP_PROFILE_HELP_PATH,
  APP_PROFILE_SETTINGS_PATH,
  APP_PROFILE_SUBSCRIPTION_PATH,
} from '../../lib/routes';

export type ProfileMenuListProps = {
  onLogout: () => void;
};

const menuItems = [
  { key: 'credits', to: APP_PROFILE_CREDITS_PATH, icon: Coins },
  { key: 'subscription', to: APP_PROFILE_SUBSCRIPTION_PATH, icon: CreditCard },
  { key: 'apiKey', to: APP_PROFILE_API_KEY_PATH, icon: KeyRound },
  { key: 'developers', to: APP_PROFILE_DEVELOPERS_PATH, icon: Code2 },
  { key: 'help', to: APP_PROFILE_HELP_PATH, icon: CircleHelp },
  { key: 'settings', to: APP_PROFILE_SETTINGS_PATH, icon: Settings },
] as const;

export function ProfileMenuList({ onLogout }: ProfileMenuListProps) {
  const locale = useLocale();

  return (
    <nav className="app-profile-menu" aria-label={t(locale, 'nav.profile')}>
      <ul className="app-profile-menu-list">
        {menuItems.map((item) => (
          <li key={item.key}>
            <Link to={item.to} className="ref-profile-menu-item">
              <span className="ref-profile-menu-icon" aria-hidden>
                <item.icon />
              </span>
              <span className="ref-profile-menu-label">{t(locale, `profile.menu.${item.key}`)}</span>
              <ChevronRight className="ref-profile-menu-chevron" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>

      <button type="button" className="ref-profile-menu-item app-profile-logout" onClick={onLogout}>
        <span className="ref-profile-menu-icon app-profile-logout-icon" aria-hidden>
          <LogOut />
        </span>
        <span className="ref-profile-menu-label app-profile-logout-label">
          {t(locale, 'profile.signOut')}
        </span>
      </button>
    </nav>
  );
}
