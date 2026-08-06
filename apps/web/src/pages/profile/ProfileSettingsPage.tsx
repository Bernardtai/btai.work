import { ProfileSubpageLayout } from '../../components/profile/ProfileSubpageLayout';
import { useLocale } from '../../hooks/useLocale';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { updateProfilePrefs, useProfilePrefs, type ProfileCurrency } from '../../lib/profilePrefs';

const CURRENCIES: ProfileCurrency[] = ['USD', 'TWD', 'CNY'];

export function ProfileSettingsPage() {
  const locale = useLocale();
  const { mode, toggleMode } = useTheme();
  const prefs = useProfilePrefs();
  const profileLabel = t(locale, 'nav.profile');
  const title = t(locale, 'profile.settings.title');

  const currency = prefs.currency ?? 'USD';
  const pushEnabled = prefs.pushNotifications ?? false;

  return (
    <ProfileSubpageLayout title={title} breadcrumb={[profileLabel, title]}>
      <div className="app-profile-settings">
        <label className="app-profile-setting-row">
          <span>{t(locale, 'profile.settings.currency')}</span>
          <select
            className="ref-form-input app-profile-setting-control"
            value={currency}
            onChange={(event) =>
              updateProfilePrefs({ currency: event.target.value as ProfileCurrency })
            }
          >
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>

        <div className="app-profile-setting-row">
          <span>{t(locale, 'profile.settings.theme')}</span>
          <button type="button" className="ref-secondary-button" onClick={toggleMode}>
            {mode === 'dark'
              ? t(locale, 'profile.settings.themeDark')
              : t(locale, 'profile.settings.themeLight')}
          </button>
        </div>

        <label className="app-profile-setting-row">
          <span>{t(locale, 'profile.settings.pushNotifications')}</span>
          <input
            type="checkbox"
            className="app-profile-setting-checkbox"
            checked={pushEnabled}
            onChange={(event) =>
              updateProfilePrefs({ pushNotifications: event.target.checked })
            }
          />
        </label>
      </div>
    </ProfileSubpageLayout>
  );
}
