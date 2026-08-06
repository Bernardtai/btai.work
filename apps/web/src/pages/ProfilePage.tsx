import { APP_VERSION } from '@btai/app-version';
import { useNavigate } from 'react-router-dom';
import { ProfileHero } from '../components/profile/ProfileHero';
import { ProfileMenuList } from '../components/profile/ProfileMenuList';
import { ProfileStatsRow } from '../components/profile/ProfileStatsRow';
import { useAuth } from '../hooks/useAuth';
import { useBootstrap } from '../hooks/useBootstrap';
import { useLocale } from '../hooks/useLocale';
import { t } from '../i18n';
import { useProfilePrefs } from '../lib/profilePrefs';
import { userDisplayName } from '../lib/userDisplay';

const MOCK_TOTAL_TASKS = 12;
const MOCK_TOTAL_CREWS = 5;

export function ProfilePage() {
  const navigate = useNavigate();
  const locale = useLocale();
  const { session, signOut } = useAuth();
  const prefs = useProfilePrefs();
  const { wallet, loading } = useBootstrap();

  if (!session) return null;

  const name = prefs.displayName?.trim() || userDisplayName(session.user);
  const subtitle = prefs.bio?.trim() || session.user.email;

  function handleLogout() {
    signOut();
    navigate('/login', { replace: true });
  }

  const body = (
    <>
      <ProfileHero name={name} subtitle={subtitle} />
      <ProfileStatsRow
        totalTasks={MOCK_TOTAL_TASKS}
        totalCrews={MOCK_TOTAL_CREWS}
        credits={wallet?.available_credits ?? 0}
        creditsLoading={loading}
      />
      <ProfileMenuList onLogout={handleLogout} />
      <p className="app-profile-version" aria-label={t(locale, 'profile.version')}>
        {t(locale, 'profile.version')} {APP_VERSION}
      </p>
    </>
  );

  return (
    <section className="app-profile mx-auto w-full max-w-xl">
      {body}
    </section>
  );
}
