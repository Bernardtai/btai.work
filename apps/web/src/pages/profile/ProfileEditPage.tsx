import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PixelButton } from '../../components/buttons/PixelButton';
import {
  ShowcaseUserAvatar,
  ShowcaseWorkerAvatar,
} from '../../components/avatars/MiniavsAvatar';
import { ProfileSubpageLayout } from '../../components/profile/ProfileSubpageLayout';
import { useShowcaseToast } from '../../components/showcase/ShowcaseToast';
import { useAuth } from '../../hooks/useAuth';
import type { AuthSession } from '../../hooks/useAuth';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { updateProfilePrefs, useProfilePrefs } from '../../lib/profilePrefs';
import { APP_PROFILE_PATH } from '../../lib/routes';
import { userAvatarSeed, userDisplayName } from '../../lib/userDisplay';

function randomSeed(): string {
  return `avatar-${Math.random().toString(36).slice(2, 10)}`;
}

type HeroAvatar =
  | { type: 'image'; src: string }
  | { type: 'miniavs'; seed: string };

function resolveEditHeroAvatar(
  session: AuthSession | null,
  avatarUrl: string,
  avatarSeed: string,
  uploadPreview: string | null,
): HeroAvatar {
  const preview = uploadPreview?.trim();
  if (preview) return { type: 'image', src: preview };

  const google = session?.user.avatar_url?.trim();
  if (google) return { type: 'image', src: google };

  const uploaded = avatarUrl.trim();
  if (uploaded) return { type: 'image', src: uploaded };

  return { type: 'miniavs', seed: avatarSeed };
}

export function ProfileEditPage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const { toast } = useShowcaseToast();
  const { session } = useAuth();
  const prefs = useProfilePrefs();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const profileLabel = t(locale, 'nav.profile');
  const title = t(locale, 'profile.edit.title');

  const [displayName, setDisplayName] = useState(
    () => prefs.displayName ?? (session ? userDisplayName(session.user) : ''),
  );
  const [bio, setBio] = useState(() => prefs.bio ?? '');
  const [avatarSeed, setAvatarSeed] = useState(
    () => prefs.avatarSeed ?? (session ? userAvatarSeed(session.user) : 'guest'),
  );
  const [avatarUrl, setAvatarUrl] = useState(() => prefs.avatarUrl ?? '');
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const heroAvatar = resolveEditHeroAvatar(session, avatarUrl, avatarSeed, uploadPreview);

  function handleAvatarChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadPreview(reader.result);
        setAvatarUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  }

  function handleSave() {
    setSaving(true);
    updateProfilePrefs({
      displayName: displayName.trim() || undefined,
      bio: bio.trim() || undefined,
      avatarSeed,
      avatarUrl: avatarUrl || undefined,
    });
    toast({
      variant: 'success',
      title: t(locale, 'profile.edit.saved'),
    });
    setSaving(false);
    navigate(APP_PROFILE_PATH);
  }

  return (
    <ProfileSubpageLayout className="app-profile-edit" title={title} breadcrumb={[profileLabel, title]}>
      <div className="app-profile-edit-hero" aria-hidden={heroAvatar.type === 'miniavs'}>
        {heroAvatar.type === 'image' ? (
          <img
            src={heroAvatar.src}
            alt={displayName}
            className="app-profile-edit-hero-img"
          />
        ) : (
          <div className="app-profile-edit-hero-miniavs">
            <ShowcaseUserAvatar variant="lg" seed={heroAvatar.seed} alt={displayName} />
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={handleAvatarChange}
      />
      <button
        type="button"
        className="ref-secondary-button app-profile-edit-change-photo"
        onClick={() => fileInputRef.current?.click()}
      >
        {t(locale, 'profile.edit.changeAvatar')}
      </button>

      <div className="app-profile-edit-avatar-row">
        <ShowcaseWorkerAvatar seed={avatarSeed} alt={displayName} />
        <button
          type="button"
          className="ref-secondary-button"
          onClick={() => setAvatarSeed(randomSeed())}
        >
          {t(locale, 'profile.edit.randomize')}
        </button>
      </div>

      <div className="app-profile-edit-form">
        <label className="app-profile-field">
          <span className="ref-type-muted">{t(locale, 'profile.edit.displayName')}</span>
          <input
            className="ref-form-input w-full"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </label>

        <label className="app-profile-field">
          <span className="ref-type-muted">{t(locale, 'profile.edit.bio')}</span>
          <textarea
            className="ref-showcase-form app-profile-bio w-full"
            rows={4}
            value={bio}
            onChange={(event) => setBio(event.target.value)}
          />
        </label>

        <PixelButton type="button" className="w-full" loading={saving} onClick={handleSave}>
          {t(locale, 'profile.edit.save')}
        </PixelButton>
      </div>
    </ProfileSubpageLayout>
  );
}
