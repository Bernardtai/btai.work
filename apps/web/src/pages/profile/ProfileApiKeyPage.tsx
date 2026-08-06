import { ProfileSubpageLayout } from '../../components/profile/ProfileSubpageLayout';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';

export function ProfileApiKeyPage() {
  const locale = useLocale();
  const profileLabel = t(locale, 'nav.profile');
  const title = t(locale, 'profile.apiKey.title');

  return (
    <ProfileSubpageLayout title={title} breadcrumb={[profileLabel, title]}>
      <p className="ref-type-muted">{t(locale, 'profile.apiKey.comingSoon')}</p>
    </ProfileSubpageLayout>
  );
}
