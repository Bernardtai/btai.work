import { useState, type ChangeEvent } from 'react';
import { ProfileSubpageLayout } from '../../components/profile/ProfileSubpageLayout';
import { useLocale } from '../../hooks/useLocale';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { setCrewNotificationsEnabled } from '../../lib/crewFinishNotification';
import { updateProfilePrefs, useProfilePrefs, type ProfileCurrency } from '../../lib/profilePrefs';

const CURRENCIES: ProfileCurrency[] = ['USD', 'TWD', 'CNY'];

export function ProfileSettingsPage() {
  const locale = useLocale();
  const { mode, toggleMode } = useTheme();
  const prefs = useProfilePrefs();
  const profileLabel = t(locale, 'nav.profile');
  const title = t(locale, 'profile.settings.title');
  const [pushDenied, setPushDenied] = useState(false);

  const currency = prefs.currency ?? 'USD';
  const pushEnabled = prefs.pushNotifications ?? false;

  async function onPushChange(event: ChangeEvent<HTMLInputElement>) {
    const want = event.target.checked;
    if (!want) {
      await setCrewNotificationsEnabled(false);
      setPushDenied(false);
      return;
    }
    const enabled = await setCrewNotificationsEnabled(true);
    setPushDenied(!enabled);
  }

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

        <div className="app-profile-setting-stack">
          <label className="app-profile-setting-row">
            <span>{t(locale, 'profile.settings.pushNotifications')}</span>
            <input
              type="checkbox"
              className="app-profile-setting-checkbox"
              checked={pushEnabled}
              onChange={(event) => void onPushChange(event)}
            />
          </label>
          <p className="ref-type-muted app-profile-setting-hint">
            {t(locale, 'profile.settings.pushNotificationsHint')}
          </p>
          {pushDenied ? (
            <p className="ref-type-muted app-profile-setting-denied" role="status">
              {t(locale, 'profile.settings.pushDenied')}
            </p>
          ) : null}
        </div>
      </div>
    </ProfileSubpageLayout>
  );
}
