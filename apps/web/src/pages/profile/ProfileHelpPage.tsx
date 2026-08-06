import { ProfileSubpageLayout } from '../../components/profile/ProfileSubpageLayout';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';

const FAQ_KEYS = ['faq1', 'faq2', 'faq3', 'faq4', 'faq5'] as const;

export function ProfileHelpPage() {
  const locale = useLocale();
  const profileLabel = t(locale, 'nav.profile');
  const title = t(locale, 'profile.help.title');

  return (
    <ProfileSubpageLayout title={title} breadcrumb={[profileLabel, title]}>
      <ul className="app-profile-faq">
        {FAQ_KEYS.map((key) => (
          <li key={key} className="ref-panel ref-panel-pad app-profile-faq-item">
            <h2 className="ref-type-h3">{t(locale, `profile.help.${key}q`)}</h2>
            <p className="ref-type-muted mt-2">{t(locale, `profile.help.${key}a`)}</p>
          </li>
        ))}
      </ul>
    </ProfileSubpageLayout>
  );
}
