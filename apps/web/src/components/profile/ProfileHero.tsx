import { Pencil } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ShowcaseUserAvatar } from '../avatars/MiniavsAvatar';
import { useAuth } from '../../hooks/useAuth';
import { useLocale } from '../../hooks/useLocale';
import { useProfilePrefs } from '../../lib/profilePrefs';
import { APP_PROFILE_EDIT_PATH } from '../../lib/routes';
import { userAvatarSeed } from '../../lib/userDisplay';
import { t } from '../../i18n';

export type ProfileHeroProps = {
  name: string;
  subtitle?: string;
};

export function ProfileHero({ name, subtitle }: ProfileHeroProps) {
  const locale = useLocale();
  const { session } = useAuth();
  const prefs = useProfilePrefs();
  const seed = prefs.avatarSeed ?? (session ? userAvatarSeed(session.user) : 'guest');
  const avatarUrl = prefs.avatarUrl?.trim();

  return (
    <div className="app-profile-hero">
      <div className="ref-profile-avatar-wrap">
        {avatarUrl ? (
          <div className="ref-avatar ref-avatar-lg">
            <img src={avatarUrl} alt={name} className="ref-miniavs-avatar" />
          </div>
        ) : (
          <ShowcaseUserAvatar variant="lg" seed={seed} alt={name} />
        )}
        <Link
          to={APP_PROFILE_EDIT_PATH}
          className="ref-camera ref-profile-edit-badge"
          aria-label={t(locale, 'profile.editProfile')}
        >
          <Pencil aria-hidden />
        </Link>
      </div>
      <h1 className="ref-type-h2 app-profile-name">{name}</h1>
      {subtitle ? <p className="ref-type-muted app-profile-subtitle">{subtitle}</p> : null}
    </div>
  );
}
