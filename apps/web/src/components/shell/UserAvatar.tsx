import { MiniavsAvatar } from '../avatars/MiniavsAvatar';
import { useAuth } from '../../hooks/useAuth';
import { userAvatarSeed, userDisplayName } from '../../lib/userDisplay';
import { cn } from '../../lib/utils';

export type UserAvatarProps = {
  size?: number;
  variant?: 'md' | 'lg' | 'nav';
  className?: string;
  seed?: string;
  alt?: string;
};

const variantSizes: Record<NonNullable<UserAvatarProps['variant']>, number> = {
  md: 44,
  lg: 148,
  nav: 28,
};

export function UserAvatar({
  size,
  variant = 'md',
  className,
  seed: seedOverride,
  alt: altOverride,
}: UserAvatarProps) {
  const { session } = useAuth();
  const seed = seedOverride ?? (session ? userAvatarSeed(session.user) : 'guest');
  const alt = altOverride ?? (session ? userDisplayName(session.user) : 'User');
  const pixelSize = size ?? variantSizes[variant];

  return (
    <div
      className={cn(
        'ref-avatar',
        variant === 'lg' && 'ref-avatar-lg',
        variant === 'nav' && 'ref-avatar-nav',
        className,
      )}
    >
      <MiniavsAvatar seed={seed} size={pixelSize} alt={alt} />
    </div>
  );
}
