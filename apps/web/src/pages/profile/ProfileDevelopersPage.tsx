import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { ProfileSubpageLayout } from '../../components/profile/ProfileSubpageLayout';

export function ProfileDevelopersPage() {
  const locale = useLocale();
  const profileLabel = t(locale, 'nav.profile');
  const title = t(locale, 'profile.developers.title');

  return (
    <ProfileSubpageLayout title={title} breadcrumb={[profileLabel, title]}>
      <p className="ref-type-muted">{t(locale, 'profile.developers.comingSoon')}</p>
    </ProfileSubpageLayout>
  );
}
